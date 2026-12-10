import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { deflateRawSync, gzipSync } from "node:zlib";
import { getTelnyxCliRelease, TELNYX_CLI_VERSION } from "../src/platform-release.ts";
import {
  extractFileFromTarGz,
  extractFileFromZip,
  IntegrityError,
  parseChecksums,
  verifyReleaseArchive,
} from "../src/release-archive.ts";

const cliDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const tempDirs: string[] = [];
const FAKE_BINARY = '#!/bin/sh\necho "telnyx version 0.40.0"\n';

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function sha256(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

// ---------- minimal archive builders (test fixtures only) ----------

function tarHeader(name: string, size: number, typeflag: string): Buffer {
  const header = Buffer.alloc(512);
  header.write(name, 0, 100, "utf8");
  header.write("0000755\0", 100, "ascii");
  header.write("0000000\0", 108, "ascii");
  header.write("0000000\0", 116, "ascii");
  header.write(`${size.toString(8).padStart(11, "0")}\0`, 124, "ascii");
  header.write("00000000000\0", 136, "ascii");
  header.write(typeflag, 156, "ascii");
  header.write("ustar\0", 257, "ascii");
  header.write("00", 263, "ascii");
  header.fill(0x20, 148, 156);
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148, "ascii");
  return header;
}

function buildTarGz(files: Array<{ name: string; data: Buffer | string; type?: string }>): Buffer {
  const parts: Buffer[] = [];
  for (const file of files) {
    const data = Buffer.from(file.data);
    parts.push(tarHeader(file.name, data.length, file.type ?? "0"), data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(parts));
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(files: Array<{ name: string; data: Buffer | string; store?: boolean }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const data = Buffer.from(file.data);
    const compressed = file.store ? data : deflateRawSync(data);
    const name = Buffer.from(file.name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(file.store ? 0 : 8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(file.store ? 0 : 8, 10);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, compressed);
    centrals.push(central, name);
    offset += local.length + name.length + compressed.length;
  }
  const centralDir = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralDir, eocd]);
}

/** Build the release archive goreleaser would publish for this host: binary at the root plus extras. */
function buildHostArchive(binary: string = FAKE_BINARY): { archiveName: string; archive: Buffer } {
  const release = getTelnyxCliRelease(process.platform, process.arch);
  assert.ok(release, `test host ${process.platform}-${process.arch} must be supported`);
  const files = [
    { name: "completions/telnyx.bash", data: "# completion" },
    { name: release.executableName, data: binary },
  ];
  const archive = release.archiveName.endsWith(".zip") ? buildZip(files) : buildTarGz(files);
  return { archiveName: release.archiveName, archive };
}

// ---------- postinstall harness ----------

function executable(path: string, body: string): void {
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
}

type ChecksumMode = "match" | "mismatch" | "missing" | "tampered-checksums-file";

function runPostinstall(options: {
  vendorOutput?: string;
  vendorExitCode?: number;
  pathOutput?: string;
  checksums?: ChecksumMode;
  downloadFails?: boolean;
  env?: Record<string, string>;
} = {}) {
  const root = mkdtempSync(join(tmpdir(), "telnyx-postinstall-"));
  tempDirs.push(root);
  for (const dir of ["scripts", "src", "fake-bin", "release"]) mkdirSync(join(root, dir));
  cpSync(join(cliDir, "scripts", "postinstall.ts"), join(root, "scripts", "postinstall.ts"));
  cpSync(join(cliDir, "src", "semantic-version.ts"), join(root, "src", "semantic-version.ts"));
  cpSync(join(cliDir, "src", "release-archive.ts"), join(root, "src", "release-archive.ts"));

  // Fake release: archive + checksums file served by the fake curl below.
  const { archiveName, archive } = buildHostArchive();
  const checksumsName = `telnyx_${TELNYX_CLI_VERSION}_checksums.txt`;
  const mode = options.checksums ?? "match";
  const archiveDigest = mode === "mismatch" ? sha256("something else") : sha256(archive);
  const listedName = mode === "missing" ? "telnyx_0.40.0_plan9_amd64.zip" : archiveName;
  const checksumsText = `${sha256("other")}  telnyx_0.40.0_linux_386.tar.gz\n${archiveDigest}  ${listedName}\n`;
  writeFileSync(join(root, "release", archiveName), archive);
  writeFileSync(join(root, "release", checksumsName), checksumsText);

  // Pin the fake checksums file in the copied platform-release.ts, as the real one pins the published file.
  const pinned = mode === "tampered-checksums-file" ? sha256("the file we expected") : sha256(checksumsText);
  const platformRelease = readFileSync(join(cliDir, "src", "platform-release.ts"), "utf8")
    .replace(/TELNYX_CLI_CHECKSUMS_SHA256 = "[0-9a-f]{64}"/, `TELNYX_CLI_CHECKSUMS_SHA256 = "${pinned}"`);
  assert.ok(platformRelease.includes(pinned));
  writeFileSync(join(root, "src", "platform-release.ts"), platformRelease);

  const vendor = join(root, "vendor", "telnyx");
  if (options.vendorOutput !== undefined) {
    mkdirSync(dirname(vendor), { recursive: true });
    executable(vendor, `echo "${options.vendorOutput}"\nexit ${options.vendorExitCode ?? 0}`);
  }
  executable(join(root, "fake-bin", "telnyx"), `echo "${options.pathOutput ?? "telnyx version 0.40.0"}"`);
  // curl -fsSL --retry 2 -o <dest> <url>: copy release/<basename url> to <dest>, logging the args.
  executable(
    join(root, "fake-bin", "curl"),
    [
      `printf '%s\\n' "$@" >> "${join(root, "download-args")}"`,
      options.downloadFails ? "exit 6" : "",
      `while [ "$#" -gt 0 ] && [ "$1" != "-o" ]; do shift; done`,
      `dest="$2"; url="$3"`,
      `cp "${join(root, "release")}/$(basename "$url")" "$dest"`,
    ].join("\n"),
  );

  const result = spawnSync(process.execPath, ["--import", "tsx", join(root, "scripts", "postinstall.ts")], {
    encoding: "utf8",
    cwd: cliDir,
    env: { ...process.env, TELNYX_AGENT_CLI_SKIP_DOWNLOAD: "", ...options.env, PATH: `${join(root, "fake-bin")}:${process.env.PATH ?? ""}` },
    timeout: 20000,
  });
  const vendorDir = join(root, "vendor");
  return {
    ...result,
    archiveName,
    downloaded: existsSync(join(root, "download-args")),
    downloadArgs: existsSync(join(root, "download-args")) ? readFileSync(join(root, "download-args"), "utf8") : "",
    installedVersion: existsSync(vendor) ? readFileSync(vendor, "utf8") : "",
    vendorFiles: existsSync(vendorDir) ? readdirSync(vendorDir).sort() : [],
  };
}

describe("postinstall vendor-first version decision", () => {
  it("refreshes a stale preferred vendor even when PATH is compatible", () => {
    const result = runPostinstall({ vendorOutput: "telnyx version 0.21.0" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.downloaded, true);
    assert.match(result.stdout, /Vendored telnyx CLI 0\.21\.0 found/);
    assert.match(result.installedVersion, /0\.40\.0/);
  });

  it("keeps a current preferred vendor without downloading", () => {
    const result = runPostinstall({
      vendorOutput: "telnyx version 0.40.0",
      pathOutput: "telnyx version 0.41.0",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.downloaded, false);
    assert.match(result.stdout, /already installed vendored/);
  });

  it("allows compatible PATH to suppress download only when vendor is absent", () => {
    const result = runPostinstall({ pathOutput: "telnyx version 0.41.0" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.downloaded, false);
    assert.match(result.stdout, /already installed on PATH/);
  });

  it("refreshes an unrelated preferred vendor even when PATH is compatible", () => {
    const result = runPostinstall({
      vendorOutput: "@telnyx/api-cli/0.33.0 darwin-arm64",
      pathOutput: "telnyx version 0.41.0",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.downloaded, true);
    assert.match(result.stdout, /Vendored telnyx CLI has an unrecognized version/);
    assert.match(result.installedVersion, /0\.40\.0/);
  });

  it("does not let an unrelated PATH candidate suppress download", () => {
    const result = runPostinstall({ pathOutput: "unrelated-tool v0.33.0" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.downloaded, true);
    assert.match(result.stdout, /telnyx CLI on PATH has an unrecognized version/);
  });

  it("refreshes a malformed preferred vendor", () => {
    const result = runPostinstall({ vendorOutput: "telnyx version definitely-not-semver" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.downloaded, true);
    assert.match(result.stdout, /Vendored telnyx CLI has an unrecognized version/);
  });

  it("refreshes a preferred vendor whose version command fails", () => {
    const result = runPostinstall({
      vendorOutput: "telnyx version 0.41.0",
      vendorExitCode: 1,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.downloaded, true);
    assert.match(result.stdout, /Vendored telnyx CLI could not be validated/);
  });
});

describe("postinstall current-host release", () => {
  it("downloads the checksums file and the exact archive for the current host", () => {
    const result = runPostinstall({ pathOutput: "unrelated-tool" });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.downloadArgs.includes(`releases/download/v0.40.0/telnyx_0.40.0_checksums.txt`));
    assert.ok(result.downloadArgs.includes(`releases/download/v0.40.0/${result.archiveName}`));
    assert.match(result.installedVersion, /0\.40\.0/);
  });
});

describe("postinstall integrity verification", () => {
  it("installs the binary when the archive matches checksums.txt, and cleans up downloads", () => {
    const result = runPostinstall({ pathOutput: "unrelated-tool", checksums: "match" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /verified \(SHA-256\) and installed/);
    assert.equal(result.installedVersion, FAKE_BINARY);
    assert.deepEqual(result.vendorFiles, ["telnyx"]);
  });

  it("fails the install, deletes the download and installs nothing on a checksum mismatch", () => {
    const result = runPostinstall({ pathOutput: "unrelated-tool", checksums: "mismatch" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /failed integrity verification/);
    assert.match(result.stderr, /SHA-256 mismatch/);
    assert.match(result.stderr, /TELNYX_AGENT_CLI_SKIP_DOWNLOAD=1/);
    assert.match(result.stderr, /nothing was installed/);
    assert.deepEqual(result.vendorFiles, []);
  });

  it("does not replace an existing vendored binary on a checksum mismatch", () => {
    const result = runPostinstall({ vendorOutput: "telnyx version 0.21.0", checksums: "mismatch" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /existing vendored telnyx CLI was kept unchanged/);
    assert.doesNotMatch(result.stderr, /nothing was installed/);
    assert.match(result.installedVersion, /0\.21\.0/);
    assert.deepEqual(result.vendorFiles, ["telnyx"]);
  });

  it("fails when checksums.txt has no entry for the archive", () => {
    const result = runPostinstall({ pathOutput: "unrelated-tool", checksums: "missing" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /no entry for telnyx_0\.40\.0_/);
    assert.deepEqual(result.vendorFiles, []);
  });

  it("fails when checksums.txt itself does not match the pinned digest", () => {
    const result = runPostinstall({ pathOutput: "unrelated-tool", checksums: "tampered-checksums-file" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /checksums file: SHA-256 mismatch/);
    assert.deepEqual(result.vendorFiles, []);
  });

  it("warns but does not fail the install when the download fails (offline)", () => {
    const result = runPostinstall({ pathOutput: "unrelated-tool", downloadFails: true });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /Failed to install telnyx CLI/);
    assert.deepEqual(result.vendorFiles, []);
  });

  it("skips the download entirely when TELNYX_AGENT_CLI_SKIP_DOWNLOAD=1", () => {
    const result = runPostinstall({ pathOutput: "unrelated-tool", env: { TELNYX_AGENT_CLI_SKIP_DOWNLOAD: "1" } });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.downloaded, false);
    assert.match(result.stdout, /skipping the telnyx CLI download/);
  });
});

describe("release archive helpers", () => {
  it("parses goreleaser checksums.txt lines", () => {
    const digest = "A".repeat(64);
    const parsed = parseChecksums(`${digest}  telnyx_0.40.0_macos_arm64.zip\r\nnot a checksum line\n`);
    assert.equal(parsed.get("telnyx_0.40.0_macos_arm64.zip"), "a".repeat(64));
    assert.equal(parsed.size, 1);
  });

  it("verifyReleaseArchive throws IntegrityError for each failure mode", () => {
    const archive = Buffer.from("archive bytes");
    const text = Buffer.from(`${sha256(archive)}  a.zip\n`);
    assert.doesNotThrow(() =>
      verifyReleaseArchive({ checksumsText: text, checksumsSha256: sha256(text), archive, archiveName: "a.zip" }));
    assert.throws(
      () => verifyReleaseArchive({ checksumsText: text, checksumsSha256: sha256("x"), archive, archiveName: "a.zip" }),
      IntegrityError,
    );
    assert.throws(
      () => verifyReleaseArchive({ checksumsText: text, checksumsSha256: sha256(text), archive, archiveName: "b.zip" }),
      IntegrityError,
    );
    assert.throws(
      () => verifyReleaseArchive({
        checksumsText: text, checksumsSha256: sha256(text), archive: Buffer.from("tampered"), archiveName: "a.zip",
      }),
      IntegrityError,
    );
  });

  it("extracts the root binary from a tar.gz, including PAX-named entries", () => {
    const pax = Buffer.from("21 path=./telnyx-pax\n");
    const archive = buildTarGz([
      { name: "completions/telnyx.bash", data: "# bash" },
      { name: "telnyx", data: "binary-a" },
      { name: "PaxHeader", data: pax, type: "x" },
      { name: "ignored", data: "binary-b" },
    ]);
    assert.equal(extractFileFromTarGz(archive, "telnyx").toString(), "binary-a");
    assert.equal(extractFileFromTarGz(archive, "telnyx-pax").toString(), "binary-b");
    assert.throws(() => extractFileFromTarGz(archive, "telnyx.exe"), /not found/);
  });

  it("never matches traversal or absolute entry names", () => {
    const names = ["../telnyx", "/telnyx", "..\\telnyx", "bin/../../telnyx"];
    const files = names.map((name) => ({ name, data: "evil" }));
    for (const archive of [buildTarGz(files), buildZip(files)]) {
      const extract = archive[0] === 0x1f ? extractFileFromTarGz : extractFileFromZip;
      assert.throws(() => extract(archive, "telnyx"), /not found/);
      assert.throws(() => extract(archive, "telnyx.exe"), /not found/);
    }
  });

  it("skips tar symlink and hardlink entries named telnyx", () => {
    for (const type of ["1", "2"]) {
      const archive = buildTarGz([{ name: "telnyx", data: "", type }]);
      assert.throws(() => extractFileFromTarGz(archive, "telnyx"), /not found/);
    }
    // A real file after a link entry is still found.
    const archive = buildTarGz([{ name: "telnyx", data: "", type: "2" }, { name: "telnyx", data: "real" }]);
    assert.equal(extractFileFromTarGz(archive, "telnyx").toString(), "real");
  });

  it("extracts deflated and stored entries from a zip", () => {
    const big = "telnyx ".repeat(10_000);
    const archive = buildZip([
      { name: "man/man1/telnyx.1.gz", data: "man", store: true },
      { name: "telnyx.exe", data: big },
      { name: "telnyx", data: "stored-binary", store: true },
    ]);
    assert.equal(extractFileFromZip(archive, "telnyx.exe").toString(), big);
    assert.equal(extractFileFromZip(archive, "telnyx").toString(), "stored-binary");
    assert.throws(() => extractFileFromZip(archive, "missing"), /not found/);
    assert.throws(() => extractFileFromZip(Buffer.from("not a zip at all, definitely not"), "telnyx"), /Not a zip/);
  });
});

// ---------- package postinstall entry (scripts/postinstall.mjs) ----------

/** Run a copy of scripts/postinstall.mjs in a bare package dir (no node_modules, so tsx does not resolve). */
function runPostinstallEntry(layout: { dist?: string; source?: boolean }) {
  const root = mkdtempSync(join(tmpdir(), "telnyx-postinstall-entry-"));
  tempDirs.push(root);
  mkdirSync(join(root, "scripts"));
  cpSync(join(cliDir, "scripts", "postinstall.mjs"), join(root, "scripts", "postinstall.mjs"));
  if (layout.source) writeFileSync(join(root, "scripts", "postinstall.ts"), "throw new Error('must not run');\n");
  if (layout.dist !== undefined) {
    mkdirSync(join(root, "dist"));
    writeFileSync(join(root, "dist", "postinstall.js"), layout.dist);
  }
  return spawnSync(process.execPath, [join(root, "scripts", "postinstall.mjs")], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, NODE_OPTIONS: "" },
    timeout: 20000,
  });
}

describe("postinstall package entry", () => {
  it("warns and exits 0 when dist is missing and tsx is unavailable", () => {
    for (const source of [false, true]) {
      const result = runPostinstallEntry({ source });
      assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
      assert.match(result.stderr, /Skipped the telnyx CLI download: dist\/postinstall\.js is missing/);
      assert.doesNotMatch(result.stderr, /ERR_MODULE_NOT_FOUND|must not run/);
    }
  });

  it("runs the compiled postinstall and keeps its exit code", () => {
    const ok = runPostinstallEntry({ dist: "console.log('compiled ran');\n" });
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /compiled ran/);
    // An integrity failure sets process.exitCode = 1; the entry must not swallow it.
    const integrity = runPostinstallEntry({ dist: "console.error('integrity failed'); process.exitCode = 1;\n" });
    assert.equal(integrity.status, 1);
    assert.match(integrity.stderr, /integrity failed/);
  });
});
