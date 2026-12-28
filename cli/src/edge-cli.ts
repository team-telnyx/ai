import { execFileSync } from "node:child_process";

const DEFAULT_TIMEOUT_MS = 15000;
const STATUS_TIMEOUT_MS = 45000;

export function resolveEdgeBinary(): string {
  return process.env.TELNYX_EDGE_PATH || "telnyx-edge";
}

function runEdge(args: string[], timeout = DEFAULT_TIMEOUT_MS): string {
  return execFileSync(resolveEdgeBinary(), args, {
    encoding: "utf8",
    timeout,
    env: { ...process.env },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export function hasEdgeCli(): boolean {
  try {
    runEdge(["--help"]);
    return true;
  } catch {
    return false;
  }
}

export function getEdgeHelp(): string {
  return runEdge(["--help"]);
}

/**
 * Resolve the installed telnyx-edge version for display only.
 * Capabilities are always detected by invoking their help surfaces instead.
 */
export function getEdgeVersion(): string | null {
  try {
    const version = matchVersion(runEdge(["--version"]));
    if (version) return version;
  } catch {
    // Older CLIs may not have --version. Fall back to the root help banner.
  }
  try {
    return matchVersion(runEdge(["--help"]));
  } catch {
    return null;
  }
}

/** Detect actor scaffolding from the command that supplies it, not a version. */
export function supportsStatefulActors(): boolean {
  try {
    return /--actor\b/i.test(runEdge(["new-func", "--help"]));
  } catch {
    return false;
  }
}

/** Detect the source-directory scaffold used by both setup handoffs. */
export function supportsNewFuncFromDir(): boolean {
  try {
    const out = runEdge(["new-func", "--help"]);
    return /\bnew-func\b/i.test(out) && /--from-dir\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect the command used by setup handoffs to publish a function. */
export function supportsShip(): boolean {
  try {
    const out = runEdge(["ship", "--help"]);
    return /\bship\b/i.test(out) && /\bfunction\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect the read-only failed-ship diagnostic and its detailed log output. */
export function supportsShipStatus(): boolean {
  try {
    const out = runEdge(["ship", "status", "--help"]);
    return /\bship\s+status\s+<function>(?:\s|\[|$)/i.test(out) && /--logs\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect deployed-function runtime logs from the released v0.5.1 help surface. */
export function supportsRuntimeLogs(): boolean {
  try {
    const out = runEdge(["logs", "--help"]);
    return /\blogs\s+<function>(?:\s|\[|$)/i.test(out) &&
      ["since", "last", "json"].every((flag) => new RegExp(`--${flag}\\b`, "i").test(out));
  } catch {
    return false;
  }
}

/** Detect the v0.5.2 HTTP-invocation log stream without inferring it from runtime logs. */
export function supportsInvocationLogs(): boolean {
  try {
    const out = runEdge(["logs", "--help"]);
    return /\blogs\s+<function>(?:\s|\[|$)/i.test(out) &&
      /--type\b[^\r\n]*(?:\bruntime\b[^\r\n]*\binvocations\b|\binvocations\b[^\r\n]*\bruntime\b)/i.test(out) &&
      ["since", "last"].every((flag) => new RegExp(`--${flag}\\b`, "i").test(out));
  } catch {
    return false;
  }
}

/** Detect the v0.5.3 live log stream directly, rather than inferring it from historical logs. */
export function supportsLiveLogTail(): boolean {
  try {
    const out = runEdge(["logs", "--help"]);
    return /\blogs\s+<function>(?:\s|\[|$)/i.test(out) && /--tail\b/i.test(out);
  } catch {
    return false;
  }
}

/**
 * Detect the complete v0.5.3 OTLP log-export lifecycle from each subcommand's
 * own help surface. Do not infer configuration support from logs alone.
 */
export function supportsLogExport(): boolean {
  try {
    const set = runEdge(["log-export", "set", "--help"]);
    const get = runEdge(["log-export", "get", "--help"]);
    const remove = runEdge(["log-export", "delete", "--help"]);
    return /\blog-export\s+set\s+<function>(?:\s|\[|$)/i.test(set) &&
      ["endpoint", "header", "runtime", "invocations"].every((flag) => new RegExp(`--${flag}\\b`, "i").test(set)) &&
      /\blog-export\s+get\s+<function>(?:\s|\[|$)/i.test(get) && /--json\b/i.test(get) &&
      /\blog-export\s+delete\s+<function>(?:\s|\[|$)/i.test(remove) && /--yes\b/i.test(remove);
  } catch {
    return false;
  }
}

/** Detect the v0.5.2 function-metrics command and every released query view. */
export function supportsFunctionMetrics(): boolean {
  try {
    const out = runEdge(["metrics", "--help"]);
    return /\bmetrics\s+<function>(?:\s|\[|$)/i.test(out) &&
      ["since", "errors", "json"].every((flag) => new RegExp(`--${flag}\\b`, "i").test(out));
  } catch {
    return false;
  }
}

/** Detect the v0.5.2 deployment-history view, including failure reasons. */
export function supportsDeployments(): boolean {
  try {
    const out = runEdge(["deployments", "--help"]);
    return /\bdeployments\s+<function>(?:\s|\[|$)/i.test(out) && /--json\b/i.test(out) &&
      /\bfail(?:ed|ure)?\b/i.test(out) && /\breason\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect non-interactive confirmation from a destructive command's own help. */
export function supportsNonInteractiveConfirmation(): boolean {
  try {
    const out = runEdge(["delete-func", "--help"]);
    return /--yes\b/i.test(out) && /confirm(?:ation)?|scripts?|\bci\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect failed-function reset directly, without relying on the CLI version. */
export function supportsResetFunc(): boolean {
  try {
    const out = runEdge(["reset-func", "--help"]);
    return /\breset-func\s+<[^>]+>/i.test(out) && /reset\b[\s\S]*\bfunction\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect reset confirmation bypass from reset-func's own help surface. */
export function supportsResetFuncNonInteractiveConfirmation(): boolean {
  try {
    const out = runEdge(["reset-func", "--help"]);
    return /--yes\b/i.test(out) && /confirm(?:ation)?|scripts?|\bci\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect the exact secret write command emitted by the setup handoffs. */
export function supportsSecretsAdd(): boolean {
  try {
    const out = runEdge(["secrets", "add", "--help"]);
    return /\bsecrets\s+add\s+<[^>]+>\s+<[^>]+>/i.test(out) && /\bsecret\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect TypeScript binding declaration generation directly. */
export function supportsTypes(): boolean {
  try {
    const out = runEdge(["types", "--help"]);
    const hasTypescript = /\btypescript\b/i.test(out);
    const hasGenerationIndicator =
      /\btypes\b/i.test(out) || /\btelnyx-env\.d\.ts\b/i.test(out) || /\bbindings\b/i.test(out);
    return hasTypescript && hasGenerationIndicator;
  } catch {
    return false;
  }
}

/** Detect KV namespace management, including its basic lifecycle commands. */
export function supportsKvStorage(): boolean {
  try {
    const out = runEdge(["storage", "kv", "--help"]);
    return /\bstorage\s+kv\b/i.test(out) && /\bkv\b[\s\S]*\bnamespace/i.test(out) &&
      ["create", "list", "get", "delete"].every((command) => new RegExp(`\\b${command}\\b`, "i").test(out));
  } catch {
    return false;
  }
}

/** Detect key CRUD beneath a KV namespace rather than inferring it from KV. */
export function supportsKvKeyManagement(): boolean {
  try {
    const out = runEdge(["storage", "kv", "key", "--help"]);
    return /\bstorage\s+kv\s+key\b/i.test(out) && /\bkeys?\b[\s\S]*\bkv\s+namespace/i.test(out) &&
      ["list", "get", "put", "delete"].every((command) => new RegExp(`\\b${command}\\b`, "i").test(out));
  } catch {
    return false;
  }
}

/**
 * Detect usable remote SQL execution. The command alone is insufficient: the
 * v0.3 workflow requires both SQL input forms and the explicit remote switch.
 */
export function supportsSqlDatabases(): boolean {
  try {
    const out = runEdge(["storage", "sqldb", "execute", "--help"]);
    return /\bstorage\s+sqldb\s+execute\s+<[^>]+>/i.test(out) &&
      ["remote", "command", "file"].every((flag) => new RegExp(`--${flag}\\b`, "i").test(out));
  } catch {
    return false;
  }
}

/** Detect both forms of v0.4.1 positional SQL parameter binding directly. */
export function supportsSqlBoundParameters(): boolean {
  try {
    const out = runEdge(["storage", "sqldb", "execute", "--help"]);
    return /--param(?:[\s=,]|$)/i.test(out) && /--param-json\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect the released SQL export surface without inferring it from SQL execute. */
export function supportsSqlDatabaseExport(): boolean {
  try {
    const out = runEdge(["storage", "sqldb", "export", "--help"]);
    return /\bstorage\s+sqldb\s+export\s+<[^>]+>/i.test(out) &&
      ["remote", "output", "table", "no-data", "no-schema"]
        .every((flag) => new RegExp(`--${flag}\\b`, "i").test(out)) &&
      /--output\b[^\r\n]*-\s+writes?\s+to\s+stdout\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect the released `execute --file -` standard-input import form. */
export function supportsSqlStdinImport(): boolean {
  try {
    const out = runEdge(["storage", "sqldb", "execute", "--help"]);
    return /\bstorage\s+sqldb\s+execute\s+<[^>]+>/i.test(out) &&
      /--remote\b/i.test(out) &&
      /--file[^\r\n]*-\s*(?:means|for|reads?\s+from)?\s*(?:standard input|stdin)\b/i.test(out);
  } catch {
    return false;
  }
}

/**
 * Detect the complete custom-domain workflow from its own help surfaces. The
 * root command must advertise every lifecycle step, certificate upload must
 * accept both PEM paths, and deletion must be safe for agents and CI.
 */
export function supportsCustomDomains(): boolean {
  try {
    const domains = runEdge(["domains", "--help"]);
    const certUpload = runEdge(["domains", "cert", "upload", "--help"]);
    const deleteDomain = runEdge(["domains", "delete", "--help"]);
    const hasLifecycle = /\bdomains?\b/i.test(domains) && /\bcustom\s+domains?\b/i.test(domains) &&
      ["add", "verify", "list", "delete", "cert"].every((command) =>
        new RegExp(`\\b${command}\\b`, "i").test(domains)
      );
    return hasLifecycle && /\bcert\s+upload\s+<[^>]+>/i.test(certUpload) &&
      /--cert\b/i.test(certUpload) && /--key\b/i.test(certUpload) &&
      /\bdelete\s+<[^>]+>/i.test(deleteDomain) && /--yes\b/i.test(deleteDomain);
  } catch {
    return false;
  }
}

/** Detect the root function-detail command introduced before v0.2.5. */
export function supportsInspect(): boolean {
  try {
    const out = runEdge(["inspect", "--help"]);
    return /\binspect(?:\s+<[^>]+>)?/i.test(out) && /\bfunction\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect the v0.2.5 persisted actor-instance listing directly. */
export function supportsActorInstances(): boolean {
  try {
    const out = runEdge(["actors", "instances", "--help"]);
    return /\binstances(?:\s+<[^>]+>)?/i.test(out) && /\bactor\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect the current-main actor metrics command without treating root metrics as equivalent. */
export function supportsActorMetrics(): boolean {
  try {
    const out = runEdge(["actors", "metrics", "--help"]);
    return /\bactors\s+metrics\s+<type>(?:\s|\[|$)/i.test(out) &&
      ["since", "json"].every((flag) => new RegExp(`--${flag}\\b`, "i").test(out));
  } catch {
    return false;
  }
}

/** Detect the released CPU sandbox lifecycle from its create command's own help. */
export function supportsCpuSandboxes(): boolean {
  try {
    const out = runEdge(["sandbox-cpu", "create", "--help"]);
    return /\bsandbox-cpu\s+create\b/i.test(out) &&
      ["image", "template", "region", "no-wait"].every((flag) =>
        new RegExp(`--${flag}\\b`, "i").test(out)
      );
  } catch {
    return false;
  }
}

/**
 * Detect CPU Sandbox auto-resume across every released mutation command.
 * Do not infer batch or update support from create alone.
 */
export function supportsCpuSandboxAutoResume(): boolean {
  try {
    const create = runEdge(["sandbox-cpu", "create", "--help"]);
    const batch = runEdge(["sandbox-cpu", "batch", "--help"]);
    const update = runEdge(["sandbox-cpu", "update", "--help"]);
    return /\bsandbox-cpu\s+create(?:\s|\[|$)/i.test(create) && /--auto-resume\b/i.test(create) &&
      /\bsandbox-cpu\s+batch(?:\s|\[|$)/i.test(batch) && /--auto-resume\b/i.test(batch) &&
      /\bsandbox-cpu\s+update\s+<[^>]+>(?:\s|\[|$)/i.test(update) && /--auto-resume\b/i.test(update);
  } catch {
    return false;
  }
}

/** Detect CPU template build/start log reads and build-log following directly. */
export function supportsCpuTemplateLogs(): boolean {
  try {
    const out = runEdge(["sandbox-cpu", "template", "logs", "--help"]);
    return /\bsandbox-cpu\s+template\s+logs\s+<id\|name>(?:\s|\[|$)/i.test(out) &&
      /--source\b[^\r\n]*\bbuild\b[^\r\n]*\bstart\b/i.test(out) &&
      /--follow\b/i.test(out) && /--region\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect the released GPU sandbox create surface without inferring it from CPU sandboxes. */
export function supportsGpuSandboxes(): boolean {
  try {
    const out = runEdge(["sandbox-gpu", "create", "--help"]);
    return /\bsandbox-gpu\s+create\b/i.test(out) &&
      ["image", "gpu", "wait"].every((flag) => new RegExp(`--${flag}\\b`, "i").test(out));
  } catch {
    return false;
  }
}

/** Detect caller-supplied GPU-create idempotency separately from basic GPU support. */
export function supportsGpuSandboxIdempotency(): boolean {
  try {
    const out = runEdge(["sandbox-gpu", "create", "--help"]);
    return /\bsandbox-gpu\s+create\b/i.test(out) && /--idempotency-key\b/i.test(out);
  } catch {
    return false;
  }
}

/**
 * Detect CPU Sandbox private-Network attachment from every released mutation
 * surface. Do not infer batch/fork/update support from create alone.
 */
export function supportsCpuSandboxPrivateNetwork(): boolean {
  try {
    const create = runEdge(["sandbox-cpu", "create", "--help"]);
    const batch = runEdge(["sandbox-cpu", "batch", "--help"]);
    const fork = runEdge(["sandbox-cpu", "fork", "--help"]);
    const set = runEdge(["sandbox-cpu", "network", "set", "--help"]);
    return /\bsandbox-cpu\s+create(?:\s|\[|$)/i.test(create) &&
      /--private-network\b[^\r\n]*\bNetwork\b/i.test(create) &&
      /\bsandbox-cpu\s+batch(?:\s|\[|$)/i.test(batch) &&
      /--private-network\b[^\r\n]*\bNetwork\b/i.test(batch) &&
      /\bsandbox-cpu\s+fork\s+<sandbox>(?:\s|\[|$)/i.test(fork) &&
      /--private-network\b[^\r\n]*\bnone\b[^\r\n]*\binherit/i.test(fork) &&
      /\bsandbox-cpu\s+network\s+set\s+<sandbox>(?:\s|\[|$)/i.test(set) &&
      /--egress\b/i.test(set) &&
      /--private-network\b[^\r\n]*\b(?:replace|none)\b/i.test(set);
  } catch {
    return false;
  }
}

/** Detect the token-only tunnel listener; protocol forwarding itself has no flag. */
export function supportsTunnelRun(): boolean {
  try {
    const out = runEdge(["tunnel", "run", "--help"]);
    return /\btunnel\s+run(?:\s|\[|$)/i.test(out) && /--token\b/i.test(out) &&
      /\b(?:relay|tunnel)\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect private-CIDR routing to a named tunnel from route add's own help. */
export function supportsPrivateNetworkTunnelRoutes(): boolean {
  try {
    const out = runEdge(["network", "route", "add", "--help"]);
    return /\bnetwork\s+route\s+add\s+<network>\s+<cidr>(?:\s|\[|$)/i.test(out) &&
      /--tunnel\b/i.test(out) && /\b(?:CIDR|route)\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect WireGuard interface and peer ingress without treating either half as sufficient. */
export function supportsWireGuardIngress(): boolean {
  try {
    const iface = runEdge(["network", "interface", "create", "--help"]);
    const peer = runEdge(["network", "peer", "create", "--help"]);
    return /\bnetwork\s+interface\s+create\s+<network>(?:\s|\[|$)/i.test(iface) &&
      /--region\b/i.test(iface) && /--wait\b/i.test(iface) && /\bWireGuard\b/i.test(iface) &&
      /\bnetwork\s+peer\s+create\s+<interface>\s+<name>(?:\s|\[|$)/i.test(peer) &&
      /--config\b/i.test(peer) && /\bwg-quick\b/i.test(peer);
  } catch {
    return false;
  }
}

/** Detect Tailscale subnet-router ingress from its specific create help. */
export function supportsTailscaleIngress(): boolean {
  try {
    const out = runEdge(["network", "router", "create", "--help"]);
    return /\bnetwork\s+router\s+create\s+<network>(?:\s|\[|$)/i.test(out) &&
      /\bTailscale\s+Subnet\s+Router\b/i.test(out) &&
      ["region", "route", "auth-key-file", "wait"].every((flag) => new RegExp(`--${flag}\\b`, "i").test(out));
  } catch {
    return false;
  }
}

/** Detect the large SQL restore path rather than inferring it from export or execute. */
export function supportsSqlDatabaseImport(): boolean {
  try {
    const out = runEdge(["storage", "sqldb", "import", "--help"]);
    return /\bstorage\s+sqldb\s+import\s+<database>(?:\s|\[|\()/i.test(out) &&
      ["file", "from-export", "yes"].every((flag) => new RegExp(`--${flag}\\b`, "i").test(out)) &&
      /\b(?:100\s*MiB|batches)\b/i.test(out);
  } catch {
    return false;
  }
}

/** Detect region selection when a SQL database is created. */
export function supportsSqlDatabaseRegion(): boolean {
  try {
    const out = runEdge(["storage", "sqldb", "create", "--help"]);
    return /\bstorage\s+sqldb\s+create\b/i.test(out) && /--region\b/i.test(out);
  } catch {
    return false;
  }
}

/**
 * Detect the complete DNS forward-zone lifecycle. Creation and each existing
 * resolver mutation have independent help surfaces, so all must be present.
 */
export function supportsNetworkDnsForwardZones(): boolean {
  try {
    const create = runEdge(["network", "dns", "create", "--help"]);
    const add = runEdge(["network", "dns", "forward-zone", "add", "--help"]);
    const remove = runEdge(["network", "dns", "forward-zone", "remove", "--help"]);
    return /\bnetwork\s+dns\s+create\s+<network>(?:\s|\[|$)/i.test(create) && /--forward-zone\b/i.test(create) &&
      /\bnetwork\s+dns\s+forward-zone\s+add\s+<name\|id>\s+<zone>=<ip>/i.test(add) && /--wait\b/i.test(add) &&
      /\bnetwork\s+dns\s+forward-zone\s+remove\s+<name\|id>\s+<zone>/i.test(remove) && /--wait\b/i.test(remove);
  } catch {
    return false;
  }
}

/** Detect the script-safe self-update confirmation flag on update's own help. */
export function supportsSelfUpdate(): boolean {
  try {
    const out = runEdge(["update", "--help"]);
    return /\bupdate(?:\s|\[|$)/i.test(out) && /--yes\b/i.test(out) &&
      /\b(?:latest|release|update)\b/i.test(out);
  } catch {
    return false;
  }
}

export type EdgeAuthStatus = {
  authenticated: boolean;
  mode: "api_key" | "oauth" | "none" | "unknown";
  raw: string;
};

/**
 * Parse `auth status` conservatively. A zero exit code or unfamiliar text is
 * not evidence of authentication: the CLI must identify a supported auth mode
 * and print its affirmative authenticated marker.
 */
export function getEdgeAuthStatus(): EdgeAuthStatus {
  const raw = runEdge(["auth", "status"]);
  const text = raw.toLowerCase();

  let mode: EdgeAuthStatus["mode"] = "unknown";
  if (/authentication status:\s*api key/i.test(raw)) {
    mode = "api_key";
  } else if (/authentication status:\s*oauth(?:\s*2\.0)?/i.test(raw)) {
    mode = "oauth";
  } else if (/authentication status:\s*none/i.test(raw) || /not authenticated/i.test(raw)) {
    mode = "none";
  }

  const positiveMarker = /status:\s*(?:✅|✓)\s*authenticated\b/i.test(raw);
  const negativeMarker =
    /not authenticated|token expired|status:\s*(?:❌|x)\b|invalid/i.test(text);
  const authenticated =
    (mode === "api_key" || mode === "oauth") && positiveMarker && !negativeMarker;

  return { authenticated, mode, raw };
}

export function supportsApiKeyAuth(): boolean {
  try {
    const out = runEdge(["auth", "api-key", "set", "--help"]);
    return /set api key for authentication/i.test(out);
  } catch {
    return false;
  }
}

export type EdgeRootStatus = {
  passed: boolean;
  raw: string;
};

/**
 * Run the networked root diagnostic. telnyx-edge currently exits successfully
 * even when an individual check fails, so require its affirmative final line.
 * The upstream check can spend 5s on connectivity and 10s validating auth;
 * allow extra process/network startup time beyond the normal help timeout.
 */
export function getEdgeRootStatus(): EdgeRootStatus {
  const raw = runEdge(["status"], STATUS_TIMEOUT_MS);
  const passed = /(?:✅|✓)\s*All checks passed\s*-\s*CLI is ready to use/i.test(raw);
  return { passed, raw };
}

export function validateEdgeFunctionName(name: string): void {
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?$/.test(name)) {
    throw new Error(
      "Invalid Edge function name: use 1–64 alphanumeric/dash characters with no leading or trailing dash.",
    );
  }
}

function matchVersion(text: string): string | null {
  const match = text.match(/v?\d+\.\d+\.\d+/);
  return match?.[0] ?? null;
}
