/**
 * fund-account private key handling: env var (--sign), stdin (--wallet-key-stdin), and the discouraged inline
 * --wallet-key. The key must never appear in output.
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveWalletKey, WALLET_KEY_ENV } from "../src/commands/fund-account.ts";
import { parseFlags } from "../src/utils/output.ts";

const cliRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const launcher = join(cliRoot, "bin", "telnyx-agent.mjs");

// Well-known public test key (Hardhat/Anvil account #0). Never holds real funds.
const TEST_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const TEST_KEY_HEX = TEST_KEY.slice(2);
const TEST_ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

const noStdin = async () => {
  throw new Error("stdin must not be read");
};

describe("resolveWalletKey", () => {
  it("is quote-only with no signing flag, even when the env var is set", async () => {
    const res = await resolveWalletKey({ amount: "5" }, { [WALLET_KEY_ENV]: TEST_KEY }, noStdin);
    assert.equal(res.key, undefined);
    assert.equal(res.error, undefined);
    assert.match(res.warnings.join("\n"), /Pass --sign/);
  });

  it("is quote-only and silent with no flag and no env var", async () => {
    const res = await resolveWalletKey({ amount: "5" }, {}, noStdin);
    assert.deepEqual(res, { warnings: [] });
  });

  it("--sign reads TELNYX_WALLET_PRIVATE_KEY", async () => {
    const res = await resolveWalletKey({ sign: true }, { [WALLET_KEY_ENV]: ` ${TEST_KEY}\n` }, noStdin);
    assert.equal(res.key, TEST_KEY);
    assert.equal(res.source, "env");
    assert.deepEqual(res.warnings, []);
  });

  it("--sign without the env var is an error", async () => {
    const res = await resolveWalletKey({ sign: true }, {}, noStdin);
    assert.match(res.error ?? "", /TELNYX_WALLET_PRIVATE_KEY is empty or unset/);
  });

  it("--wallet-key-stdin reads and trims stdin", async () => {
    const res = await resolveWalletKey({ "wallet-key-stdin": true }, {}, async () => `${TEST_KEY}\n`, false);
    assert.equal(res.key, TEST_KEY);
    assert.equal(res.source, "stdin");
  });

  it("--wallet-key-stdin refuses a terminal instead of waiting with the key echoed", async () => {
    const res = await resolveWalletKey({ "wallet-key-stdin": true }, {}, noStdin, true);
    assert.equal(res.key, undefined);
    assert.match(res.error ?? "", /expects the key piped on stdin/);
    assert.match(res.error ?? "", /TELNYX_WALLET_PRIVATE_KEY/);
  });

  it("--wallet-key-stdin with empty stdin is an error", async () => {
    const res = await resolveWalletKey({ "wallet-key-stdin": true }, {}, async () => "  \n", false);
    assert.match(res.error ?? "", /nothing was read from stdin/);
  });

  it("--wallet-key still works but warns, without echoing the key", async () => {
    const res = await resolveWalletKey({ "wallet-key": TEST_KEY }, {}, noStdin);
    assert.equal(res.key, TEST_KEY);
    assert.equal(res.source, "flag");
    assert.match(res.warnings.join("\n"), /shell history/);
    assert.ok(!res.warnings.join("\n").includes(TEST_KEY_HEX));
  });

  it("rejects more than one key source", async () => {
    const res = await resolveWalletKey({ "wallet-key": TEST_KEY, sign: true }, { [WALLET_KEY_ENV]: TEST_KEY }, noStdin);
    assert.match(res.error ?? "", /only one of/);
    assert.ok(!res.error!.includes(TEST_KEY_HEX));
  });

  it("rejects --wallet-key without a value", async () => {
    const res = await resolveWalletKey({ "wallet-key": true }, {}, noStdin);
    assert.match(res.error ?? "", /needs a value/);
  });

  it("parses --sign and --wallet-key-stdin as presence flags for fund-account", () => {
    const { flags } = parseFlags(["fund-account", "--sign", "--amount", "5", "--wallet-key-stdin"]);
    assert.equal(flags.sign, true);
    assert.equal(flags["wallet-key-stdin"], true);
    assert.equal(flags.amount, "5");
  });
});

describe("fund-account end to end (mock API)", () => {
  let server: Server;
  let baseUrl = "";
  const paymentBodies: Array<Record<string, unknown>> = [];

  before(async () => {
    server = createServer((req, res) => {
      let raw = "";
      req.on("data", (chunk) => (raw += chunk));
      req.on("end", () => {
        const path = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
        const send = (data: unknown) => {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ data }));
        };
        if (req.method === "GET" && path === "/balance") return send({ balance: "1.00" });
        if (req.method === "POST" && path === "/x402/credit_account/quote") {
          return send({
            id: "quote_test",
            payment_requirements: {
              validBefore: 4102444800,
              accepts: [{ value: "5000000", payTo: "0x000000000000000000000000000000000000dEaD", network: "eip155:8453" }],
            },
          });
        }
        if (req.method === "POST" && path === "/x402/credit_account") {
          paymentBodies.push(JSON.parse(raw));
          return send({ id: "txn_test", status: "settled" });
        }
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ errors: [{ detail: `no route ${req.method} ${path}` }] }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
  });

  after(() => new Promise<void>((resolve) => server.close(() => resolve())));

  function runFund(args: string[], options: { env?: Record<string, string>; stdin?: string } = {}) {
    return new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        TELNYX_API_KEY: "KEY_test",
        TELNYX_API_BASE_URL: baseUrl,
        HOME: "/tmp/nonexistent-home-for-fund-account-test",
        ...options.env,
      };
      if (!options.env?.[WALLET_KEY_ENV]) delete env[WALLET_KEY_ENV];
      const child = spawn(process.execPath, [launcher, "fund-account", "--amount", "5.00", ...args], { cwd: cliRoot, env });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk) => (stdout += chunk));
      child.stderr.on("data", (chunk) => (stderr += chunk));
      child.stdin.end(options.stdin ?? "");
      child.on("close", (status) => resolve({ status, stdout, stderr }));
    });
  }

  function decodedPayment(): { payload: { authorization: { from: string } } } {
    const body = paymentBodies.at(-1)!;
    return JSON.parse(Buffer.from(String(body.payment_signature), "base64").toString("utf8"));
  }

  it("signs with TELNYX_WALLET_PRIVATE_KEY via --sign and never prints the key", async () => {
    const before = paymentBodies.length;
    const res = await runFund(["--sign"], { env: { [WALLET_KEY_ENV]: TEST_KEY } });
    assert.equal(res.status, 0, res.stderr);
    assert.equal(paymentBodies.length, before + 1);
    assert.equal(decodedPayment().payload.authorization.from, TEST_ADDRESS);
    assert.ok(!`${res.stdout}${res.stderr}`.includes(TEST_KEY_HEX));
    assert.doesNotMatch(res.stderr, /shell history/);
  });

  it("signs with a key piped on stdin via --wallet-key-stdin", async () => {
    const before = paymentBodies.length;
    const res = await runFund(["--wallet-key-stdin", "--json"], { stdin: `${TEST_KEY}\n` });
    assert.equal(res.status, 0, res.stderr);
    assert.equal(paymentBodies.length, before + 1);
    assert.equal(JSON.parse(res.stdout).status, "settled");
    assert.ok(!`${res.stdout}${res.stderr}`.includes(TEST_KEY_HEX));
  });

  it("keeps --wallet-key working with a warning on stderr", async () => {
    const before = paymentBodies.length;
    const res = await runFund(["--wallet-key", TEST_KEY]);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(paymentBodies.length, before + 1);
    assert.match(res.stderr, /--wallet-key puts your private key in shell history/);
    assert.ok(!`${res.stdout}${res.stderr}`.includes(TEST_KEY_HEX));
  });

  it("only fetches a quote when the env var is set without --sign", async () => {
    const before = paymentBodies.length;
    const res = await runFund(["--json"], { env: { [WALLET_KEY_ENV]: TEST_KEY } });
    assert.equal(res.status, 0, res.stderr);
    assert.equal(paymentBodies.length, before);
    assert.equal(JSON.parse(res.stdout).quote_id, "quote_test");
    assert.match(res.stderr, /Pass --sign/);
  });

  it("does not echo an invalid key", async () => {
    const bogus = "0xnot-a-real-key-but-still-secret";
    const res = await runFund(["--sign"], { env: { [WALLET_KEY_ENV]: bogus } });
    assert.equal(res.status, 1);
    assert.match(`${res.stdout}${res.stderr}`, /Invalid wallet key from TELNYX_WALLET_PRIVATE_KEY/);
    assert.ok(!`${res.stdout}${res.stderr}`.includes("still-secret"));
  });
});
