import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = join(__dirname, "..", "bin", "telnyx-agent.ts");

type AuthMode = "none" | "oauth" | "api_key" | "expired_oauth" | "unknown";
type FakeEdgeOptions = {
  auth?: AuthMode;
  rootStatus?: "pass" | "fail" | "unknown";
  inspect?: boolean;
  actorInstances?: boolean;
  actorMetrics?: boolean;
  actorMetricsTypeUsage?: boolean;
  actorMetricsSince?: boolean;
  actorMetricsJson?: boolean;
  newFuncFromDir?: boolean;
  secretsAdd?: boolean;
  ship?: boolean;
  shipStatusFunctionUsage?: boolean;
  shipStatusLogs?: boolean;
  runtimeLogsFunctionUsage?: boolean;
  runtimeLogsSince?: boolean;
  runtimeLogsLast?: boolean;
  runtimeLogsJson?: boolean;
  invocationLogsType?: boolean;
  invocationLogsRuntime?: boolean;
  invocationLogsInvocations?: boolean;
  liveLogTail?: boolean;
  logExport?: boolean;
  logExportEndpoint?: boolean;
  logExportHeader?: boolean;
  logExportRuntime?: boolean;
  logExportInvocations?: boolean;
  logExportGetJson?: boolean;
  logExportDeleteYes?: boolean;
  metrics?: boolean;
  metricsFunctionUsage?: boolean;
  metricsSince?: boolean;
  metricsErrors?: boolean;
  metricsJson?: boolean;
  deployments?: boolean;
  deploymentsFunctionUsage?: boolean;
  deploymentsJson?: boolean;
  deploymentsFailureReason?: boolean;
  resetFunc?: boolean;
  resetNoninteractiveConfirmation?: boolean;
  noninteractiveConfirmation?: boolean;
  types?: boolean;
  typesHelp?: string;
  kvStorage?: boolean;
  kvKeyManagement?: boolean;
  sqlDatabases?: boolean;
  sqlParam?: boolean;
  sqlParamJson?: boolean;
  sqlDatabaseExport?: boolean;
  sqlDatabaseExportNoSchema?: boolean;
  sqlDatabaseExportStdout?: boolean;
  sqlStdinImport?: boolean;
  customDomainCommands?: Array<"add" | "verify" | "list" | "delete" | "cert">;
  customDomainCertUpload?: boolean;
  customDomainCertFlag?: boolean;
  customDomainKeyFlag?: boolean;
  customDomainDeleteYes?: boolean;
  cpuSandboxes?: boolean;
  cpuSandboxTemplate?: boolean;
  cpuSandboxRegion?: boolean;
  cpuSandboxNoWait?: boolean;
  cpuSandboxAutoResume?: boolean;
  cpuSandboxBatchAutoResume?: boolean;
  cpuSandboxUpdateAutoResume?: boolean;
  cpuTemplateLogs?: boolean;
  cpuTemplateLogsSource?: boolean;
  cpuTemplateLogsFollow?: boolean;
  cpuTemplateLogsRegion?: boolean;
  gpuSandboxes?: boolean;
  gpuSandboxImage?: boolean;
  gpuSandboxGpu?: boolean;
  gpuSandboxWait?: boolean;
  gpuSandboxIdempotency?: boolean;
  cpuSandboxPrivateNetwork?: boolean;
  tunnelRun?: boolean;
  privateNetworkTunnelRoutes?: boolean;
  wireguardIngress?: boolean;
  tailscaleIngress?: boolean;
  sqlDatabaseImport?: boolean;
  sqlDatabaseRegion?: boolean;
  networkDnsForwardZone?: boolean;
  networkDnsForwardZoneAddWait?: boolean;
  networkDnsForwardZoneRemoveWait?: boolean;
  selfUpdate?: boolean;
  argLog?: boolean;
};

function withFakeEdgeCli(options: FakeEdgeOptions | AuthMode = "api_key") {
  const config: FakeEdgeOptions = typeof options === "string" ? { auth: options } : options;
  const auth = config.auth ?? "api_key";
  const rootStatus = config.rootStatus ?? (auth === "api_key" || auth === "oauth" ? "pass" : "fail");
  const inspect = config.inspect ?? true;
  const actorInstances = config.actorInstances ?? true;
  const actorMetrics = config.actorMetrics ?? true;
  const actorMetricsTypeUsage = config.actorMetricsTypeUsage ?? true;
  const actorMetricsSince = config.actorMetricsSince ?? true;
  const actorMetricsJson = config.actorMetricsJson ?? true;
  const newFuncFromDir = config.newFuncFromDir ?? true;
  const secretsAdd = config.secretsAdd ?? true;
  const ship = config.ship ?? true;
  const shipStatusFunctionUsage = config.shipStatusFunctionUsage ?? true;
  const shipStatusLogs = config.shipStatusLogs ?? true;
  const runtimeLogsFunctionUsage = config.runtimeLogsFunctionUsage ?? true;
  const runtimeLogsSince = config.runtimeLogsSince ?? true;
  const runtimeLogsLast = config.runtimeLogsLast ?? true;
  const runtimeLogsJson = config.runtimeLogsJson ?? true;
  const invocationLogsType = config.invocationLogsType ?? true;
  const invocationLogsRuntime = config.invocationLogsRuntime ?? true;
  const invocationLogsInvocations = config.invocationLogsInvocations ?? true;
  const liveLogTail = config.liveLogTail ?? true;
  const logExport = config.logExport ?? true;
  const logExportEndpoint = config.logExportEndpoint ?? true;
  const logExportHeader = config.logExportHeader ?? true;
  const logExportRuntime = config.logExportRuntime ?? true;
  const logExportInvocations = config.logExportInvocations ?? true;
  const logExportGetJson = config.logExportGetJson ?? true;
  const logExportDeleteYes = config.logExportDeleteYes ?? true;
  const metrics = config.metrics ?? true;
  const metricsFunctionUsage = config.metricsFunctionUsage ?? true;
  const metricsSince = config.metricsSince ?? true;
  const metricsErrors = config.metricsErrors ?? true;
  const metricsJson = config.metricsJson ?? true;
  const deployments = config.deployments ?? true;
  const deploymentsFunctionUsage = config.deploymentsFunctionUsage ?? true;
  const deploymentsJson = config.deploymentsJson ?? true;
  const deploymentsFailureReason = config.deploymentsFailureReason ?? true;
  const resetFunc = config.resetFunc ?? true;
  const resetNoninteractiveConfirmation = config.resetNoninteractiveConfirmation ?? false;
  const noninteractiveConfirmation = config.noninteractiveConfirmation ?? true;
  const types = config.types ?? true;
  const typesHelp = config.typesHelp ?? "Generate TypeScript binding types\nUsage: telnyx-edge types [flags]";
  const kvStorage = config.kvStorage ?? true;
  const kvKeyManagement = config.kvKeyManagement ?? true;
  const sqlDatabases = config.sqlDatabases ?? true;
  const sqlParam = config.sqlParam ?? true;
  const sqlParamJson = config.sqlParamJson ?? true;
  const sqlDatabaseExport = config.sqlDatabaseExport ?? true;
  const sqlDatabaseExportNoSchema = config.sqlDatabaseExportNoSchema ?? true;
  const sqlDatabaseExportStdout = config.sqlDatabaseExportStdout ?? true;
  const sqlStdinImport = config.sqlStdinImport ?? true;
  const customDomainCommands = config.customDomainCommands ?? ["add", "verify", "list", "delete", "cert"];
  const customDomainCertUpload = config.customDomainCertUpload ?? true;
  const customDomainCertFlag = config.customDomainCertFlag ?? true;
  const customDomainKeyFlag = config.customDomainKeyFlag ?? true;
  const customDomainDeleteYes = config.customDomainDeleteYes ?? true;
  const cpuSandboxes = config.cpuSandboxes ?? true;
  const cpuSandboxTemplate = config.cpuSandboxTemplate ?? true;
  const cpuSandboxRegion = config.cpuSandboxRegion ?? true;
  const cpuSandboxNoWait = config.cpuSandboxNoWait ?? true;
  const cpuSandboxAutoResume = config.cpuSandboxAutoResume ?? true;
  const cpuSandboxBatchAutoResume = config.cpuSandboxBatchAutoResume ?? true;
  const cpuSandboxUpdateAutoResume = config.cpuSandboxUpdateAutoResume ?? true;
  const cpuTemplateLogs = config.cpuTemplateLogs ?? true;
  const cpuTemplateLogsSource = config.cpuTemplateLogsSource ?? true;
  const cpuTemplateLogsFollow = config.cpuTemplateLogsFollow ?? true;
  const cpuTemplateLogsRegion = config.cpuTemplateLogsRegion ?? true;
  const gpuSandboxes = config.gpuSandboxes ?? true;
  const gpuSandboxImage = config.gpuSandboxImage ?? true;
  const gpuSandboxGpu = config.gpuSandboxGpu ?? true;
  const gpuSandboxWait = config.gpuSandboxWait ?? true;
  const gpuSandboxIdempotency = config.gpuSandboxIdempotency ?? true;
  const cpuSandboxPrivateNetwork = config.cpuSandboxPrivateNetwork ?? true;
  const tunnelRun = config.tunnelRun ?? true;
  const privateNetworkTunnelRoutes = config.privateNetworkTunnelRoutes ?? true;
  const wireguardIngress = config.wireguardIngress ?? true;
  const tailscaleIngress = config.tailscaleIngress ?? true;
  const sqlDatabaseImport = config.sqlDatabaseImport ?? true;
  const sqlDatabaseRegion = config.sqlDatabaseRegion ?? true;
  const networkDnsForwardZone = config.networkDnsForwardZone ?? true;
  const networkDnsForwardZoneAddWait = config.networkDnsForwardZoneAddWait ?? true;
  const networkDnsForwardZoneRemoveWait = config.networkDnsForwardZoneRemoveWait ?? true;
  const selfUpdate = config.selfUpdate ?? true;
  const tempDir = mkdtempSync(join(tmpdir(), "telnyx-edge-fake-"));
  const binDir = join(tempDir, "bin");
  const argsLog = join(tempDir, "args.jsonl");
  mkdirSync(binDir, { recursive: true });
  const fakeEdge = join(binDir, "telnyx-edge");
  writeFileSync(
    fakeEdge,
    `#!/usr/bin/env node
const args = process.argv.slice(2);
if (process.env.EDGE_ARGS_LOG) {
  require('node:fs').appendFileSync(process.env.EDGE_ARGS_LOG, JSON.stringify(args) + "\\n");
}
if (args.includes('--version')) {
  console.log('telnyx-edge v0.5.0');
  process.exit(0);
}
if (args[0] === 'new-func' && args.includes('--help')) {
  console.log(['Create a new edge computing function', '', 'Usage: telnyx-edge new-func [flags]', '', 'Flags:', '      --actor             Scaffold a StatefulActor project', ...(${newFuncFromDir} ? ['      --from-dir string   Copy files from existing directory'] : []), '  -h, --help              help for new-func', '  -n, --name string       Name of the function to create'].join('\\n'));
  process.exit(0);
}
if (args[0] === 'auth' && args[1] === 'api-key' && args[2] === 'set' && args.includes('--help')) {
  console.log('Set API key for authentication. The API key must be provided as an argument.');
  process.exit(0);
}
if (args[0] === 'secrets' && args[1] === 'add' && args.includes('--help')) {
  if (${secretsAdd}) {
    console.log('Add or update a secret\\nUsage: telnyx-edge secrets add <key> <value> [flags]');
    process.exit(0);
  }
  process.stderr.write('unknown command "add"\\n');
  process.exit(1);
}
if (args[0] === 'ship' && args[1] === 'status' && args.includes('--help')) {
  console.log(['Show why a function ship failed', 'Usage: telnyx-edge ship status ${shipStatusFunctionUsage ? "<function>" : "[flags]"}', ...(${shipStatusLogs} ? ['      --logs  Also print the build log or crash output'] : [])].join('\\n'));
  process.exit(0);
}
if (args[0] === 'logs' && args.includes('--help')) {
  console.log(['Read deployed function runtime logs', 'Usage: telnyx-edge logs ${runtimeLogsFunctionUsage ? "<function>" : "[flags]"}', ...(${runtimeLogsSince} ? ['      --since duration  Look back over a historical window'] : []), ...(${runtimeLogsLast} ? ['  -n, --last int  Maximum number of log lines'] : []), ...(${runtimeLogsJson} ? ['      --json  Print JSON output'] : []), ...(${liveLogTail} ? ['      --tail  Stream live logs until interrupted'] : []), ...(${invocationLogsType} ? ['      --type string  Select ' + (${invocationLogsRuntime} ? 'runtime' : '') + (${invocationLogsInvocations} ? ' invocations' : '') + ' logs'] : [])].join('\\n'));
  process.exit(0);
}
if (args[0] === 'log-export' && args[1] === 'set' && args.includes('--help')) {
  if (${logExport}) {
    console.log(['Configure OTLP log export', 'Usage: telnyx-edge log-export set <function> [flags]', ...(${logExportEndpoint} ? ['      --endpoint string  HTTPS OTLP endpoint'] : []), ...(${logExportHeader} ? ['      --header strings  Header to attach to every export'] : []), ...(${logExportRuntime} ? ['      --runtime  Export runtime logs'] : []), ...(${logExportInvocations} ? ['      --invocations  Export invocation logs'] : [])].join('\\n'));
    process.exit(0);
  }
  process.stderr.write('unknown command "log-export"\\n');
  process.exit(1);
}
if (args[0] === 'log-export' && args[1] === 'get' && args.includes('--help')) {
  if (${logExport}) {
    console.log(['Show OTLP log-export configuration', 'Usage: telnyx-edge log-export get <function> [flags]', ...(${logExportGetJson} ? ['      --json  Print JSON output'] : [])].join('\\n'));
    process.exit(0);
  }
  process.stderr.write('unknown command "log-export"\\n');
  process.exit(1);
}
if (args[0] === 'log-export' && args[1] === 'delete' && args.includes('--help')) {
  if (${logExport}) {
    console.log(['Delete OTLP log-export configuration', 'Usage: telnyx-edge log-export delete <function> [flags]', ...(${logExportDeleteYes} ? ['  -y, --yes  Skip the confirmation prompt'] : [])].join('\\n'));
    process.exit(0);
  }
  process.stderr.write('unknown command "log-export"\\n');
  process.exit(1);
}
if (args[0] === 'metrics' && args.includes('--help')) {
  if (${metrics}) {
    console.log(['Summarize function request and resource metrics', 'Usage: telnyx-edge metrics ${metricsFunctionUsage ? "<function>" : "[flags]"}', ...(${metricsSince} ? ['      --since duration  Look back over a window'] : []), ...(${metricsErrors} ? ['      --errors  Show the HTTP-error view'] : []), ...(${metricsJson} ? ['      --json  Print raw aggregate JSON'] : [])].join('\\n'));
    process.exit(0);
  }
  process.stderr.write('unknown command "metrics"\\n');
  process.exit(1);
}
if (args[0] === 'deployments' && args.includes('--help')) {
  if (${deployments}) {
    console.log(['Show function deploy history with failure reasons', 'Usage: telnyx-edge deployments ${deploymentsFunctionUsage ? "<function>" : "[flags]"}', ...(${deploymentsJson} ? ['      --json  Print API response JSON'] : []), ...(${deploymentsFailureReason} ? ['Show each failed ship stage and reason'] : [])].join('\\n'));
    process.exit(0);
  }
  process.stderr.write('unknown command "deployments"\\n');
  process.exit(1);
}
if (args[0] === 'ship' && args.includes('--help')) {
  if (${ship}) {
    console.log('Ship a function to Telnyx edge infrastructure\\nUsage: telnyx-edge ship [flags]');
    process.exit(0);
  }
  process.stderr.write('unknown command "ship"\\n');
  process.exit(1);
}
if (args[0] === 'reset-func' && args.includes('--help')) {
  if (${resetFunc}) {
    console.log(['Reset a failed function back to the created state', 'Usage: telnyx-edge reset-func <function-name> [flags]', ...(${resetNoninteractiveConfirmation} ? ['  -y, --yes  Skip the confirmation prompt (for scripts and CI)'] : [])].join('\\n'));
    process.exit(0);
  }
  process.stderr.write('unknown command "reset-func"\\n');
  process.exit(1);
}
if (args[0] === 'delete-func' && args.includes('--help')) {
  if (${noninteractiveConfirmation}) {
    console.log('Delete an edge function after confirmation\\n  -y, --yes  Skip the confirmation prompt (for scripts and CI)');
    process.exit(0);
  }
  console.log('Delete an edge function');
  process.exit(0);
}
if (args[0] === 'types' && args.includes('--help')) {
  if (${types}) {
    console.log(${JSON.stringify(typesHelp)});
    process.exit(0);
  }
  process.stderr.write('unknown command "types"\\n');
  process.exit(1);
}
if (args[0] === 'storage' && args[1] === 'kv' && args[2] === 'key' && args.includes('--help')) {
  if (${kvKeyManagement}) {
    console.log('Manage keys in a KV namespace\\nUsage: telnyx-edge storage kv key [command]\\nCommands: list get put delete');
    process.exit(0);
  }
  process.stderr.write('unknown command "key"\\n');
  process.exit(1);
}
if (args[0] === 'storage' && args[1] === 'kv' && args.includes('--help')) {
  if (${kvStorage}) {
    console.log('Manage KV storage namespaces\\nUsage: telnyx-edge storage kv [command]\\nCommands: create list get delete key');
    process.exit(0);
  }
  process.stderr.write('unknown command "kv"\\n');
  process.exit(1);
}
if (args[0] === 'storage' && args[1] === 'sqldb' && args[2] === 'create' && args.includes('--help')) {
  console.log(['Create a new SQL database', 'Usage: telnyx-edge storage sqldb create --name <name>' + (${sqlDatabaseRegion} ? ' [--region <region>]' : ''), ...(${sqlDatabaseRegion} ? ['      --region string  Region to host the database in'] : [])].join('\\n'));
  process.exit(0);
}
if (args[0] === 'storage' && args[1] === 'sqldb' && args[2] === 'execute' && args.includes('--help')) {
  if (${sqlDatabases}) {
    console.log(['Run SQL against a SQL database', 'Usage: telnyx-edge storage sqldb execute <database> [flags]', '--remote  --command string  --file string', ...(${sqlStdinImport} ? ['Use --file - for standard input'] : []), ...(${sqlParam} ? ['--param string'] : []), ...(${sqlParamJson} ? ['--param-json string'] : [])].join('\\n'));
    process.exit(0);
  }
  console.log('Usage: telnyx-edge storage sqldb execute <database> [flags]\\n--remote --command string');
  process.exit(0);
}
if (args[0] === 'storage' && args[1] === 'sqldb' && args[2] === 'export' && args.includes('--help')) {
  if (${sqlDatabaseExport}) {
    console.log(['Export a remote SQL database', 'Usage: telnyx-edge storage sqldb export <database> [flags]', '--remote  --table strings  --no-data', '--output string  Path to SQL file' + (${sqlDatabaseExportStdout} ? ' (- writes to stdout)' : ''), ...(${sqlDatabaseExportNoSchema} ? ['--no-schema'] : [])].join('\\n'));
    process.exit(0);
  }
  process.stderr.write('unknown command "export"\\n');
  process.exit(1);
}
if (args[0] === 'domains' && args[1] === 'cert' && args[2] === 'upload' && args.includes('--help')) {
  if (${customDomainCertUpload}) {
    console.log(['Upload a TLS certificate for a custom domain', 'Usage: telnyx-edge domains cert upload <hostname> [flags]', ...(${customDomainCertFlag} ? ['      --cert string  Path to PEM-encoded TLS certificate file'] : []), ...(${customDomainKeyFlag} ? ['      --key string   Path to PEM-encoded private key file'] : [])].join('\\n'));
    process.exit(0);
  }
  process.stderr.write('unknown command "upload"\\n');
  process.exit(1);
}
if (args[0] === 'domains' && args[1] === 'delete' && args.includes('--help')) {
  console.log(['Delete a custom domain mapping', 'Usage: telnyx-edge domains delete <hostname> [flags]', ...(${customDomainDeleteYes} ? ['  -y, --yes  Skip the confirmation prompt (for scripts and CI)'] : [])].join('\\n'));
  process.exit(0);
}
if (args[0] === 'domains' && args.length === 2 && args.includes('--help')) {
  const commands = ${JSON.stringify(customDomainCommands)};
  console.log(['Manage custom domains for edge computing functions', 'Usage: telnyx-edge domains [command]', 'Available Commands:', ...commands.map((command) => '  ' + command)].join('\\n'));
  process.exit(0);
}
if (args[0] === 'inspect' && args.includes('--help')) {
  if (${inspect}) {
    console.log('Usage: telnyx-edge inspect <function>\\nShow a function full details and actor bindings');
    process.exit(0);
  }
  process.stderr.write('unknown command "inspect"\\n');
  process.exit(1);
}
if (args[0] === 'actors' && args[1] === 'instances' && args.includes('--help')) {
  if (${actorInstances}) {
    console.log('Usage: telnyx-edge actors instances <type>\\nList persisted instances of an actor type');
    process.exit(0);
  }
  process.stderr.write('unknown command "instances"\\n');
  process.exit(1);
}
if (args[0] === 'actors' && args[1] === 'metrics' && args.includes('--help')) {
  if (${actorMetrics}) {
    console.log(['Summarize StatefulActor request and resource metrics', 'Usage: telnyx-edge actors metrics ${actorMetricsTypeUsage ? "<type>" : "[flags]"}', ...(${actorMetricsSince} ? ['      --since duration  Look back over a window'] : []), ...(${actorMetricsJson} ? ['      --json  Print raw aggregate JSON'] : [])].join('\\n'));
    process.exit(0);
  }
  process.stderr.write('unknown command "metrics"\\n');
  process.exit(1);
}
if (args[0] === 'sandbox-cpu' && args[1] === 'create' && args.includes('--help')) {
  if (${cpuSandboxes}) {
    console.log(['Create a sandbox and wait until it runs', 'Usage: telnyx-edge sandbox-cpu create [flags] [-- COMMAND [ARG...]]', ...(${cpuSandboxTemplate} ? ['      --image string  Container image reference', '      --template string  Template id or name to start from'] : ['      --image string  Container image reference']), ...(${cpuSandboxRegion} ? ['      --region string  Region to run in'] : []), ...(${cpuSandboxNoWait} ? ['      --no-wait  Return as soon as it is created'] : []), ...(${cpuSandboxAutoResume} ? ['      --auto-resume  Wake from a pause when a request reaches a port'] : []), ...(${cpuSandboxPrivateNetwork} ? ['      --private-network string  Attach a Network by UUID'] : [])].join('\\n'));
    process.exit(0);
  }
  process.stderr.write('unknown command "sandbox-cpu"\\n');
  process.exit(1);
}
if (args[0] === 'sandbox-cpu' && args[1] === 'update' && args.includes('--help')) {
  console.log(['Update a sandbox', 'Usage: telnyx-edge sandbox-cpu update <id|name> [flags]', ...(${cpuSandboxUpdateAutoResume} ? ['      --auto-resume  Wake from a pause when a request reaches a port'] : [])].join('\\n'));
  process.exit(0);
}
if (args[0] === 'sandbox-cpu' && args[1] === 'batch' && args.includes('--help')) {
  console.log(['Create a batch of sandboxes', 'Usage: telnyx-edge sandbox-cpu batch [flags]', ...(${cpuSandboxBatchAutoResume} ? ['      --auto-resume  Wake from a pause when a request reaches a port'] : []), ...(${cpuSandboxPrivateNetwork} ? ['      --private-network string  Attach a Network by UUID'] : [])].join('\\n'));
  process.exit(0);
}
if (args[0] === 'sandbox-cpu' && args[1] === 'fork' && args.includes('--help')) {
  console.log(['Fork a sandbox', 'Usage: telnyx-edge sandbox-cpu fork <sandbox> [flags]', ...(${cpuSandboxPrivateNetwork} ? ['      --private-network string  Attach a Network by UUID or use none to detach; omit to inherit'] : [])].join('\\n'));
  process.exit(0);
}
if (args[0] === 'sandbox-cpu' && args[1] === 'network' && args[2] === 'set' && args.includes('--help')) {
  console.log(['Replace outbound policy', 'Usage: telnyx-edge sandbox-cpu network set <sandbox> [flags]', '      --egress string  Outbound mode', ...(${cpuSandboxPrivateNetwork} ? ['      --private-network string  Attach or replace a Network by UUID, or use none to detach'] : [])].join('\\n'));
  process.exit(0);
}
if (args[0] === 'sandbox-cpu' && args[1] === 'template' && args[2] === 'logs' && args.includes('--help')) {
  if (${cpuTemplateLogs}) {
    console.log(['Read template build logs or start-command output', 'Usage: telnyx-edge sandbox-cpu template logs <id|name>', ...(${cpuTemplateLogsSource} ? ['      --source string  build image logs or start command output'] : []), ...(${cpuTemplateLogsFollow} ? ['  -f, --follow  Follow the build log'] : []), ...(${cpuTemplateLogsRegion} ? ['      --region string  Region, e.g. us-east-2'] : [])].join('\\n'));
    process.exit(0);
  }
  process.stderr.write('unknown command "template"\\n');
  process.exit(1);
}
if (args[0] === 'sandbox-gpu' && args[1] === 'create' && args.includes('--help')) {
  if (${gpuSandboxes}) {
    console.log(['Start a sandbox', 'Usage: telnyx-edge sandbox-gpu create --image <ref> --gpu <TYPE[:COUNT]> [flags]', ...(${gpuSandboxImage} ? ['      --image string  Container image (required)'] : []), ...(${gpuSandboxGpu} ? ['      --gpu string  GPUs as TYPE[:COUNT] (required)'] : []), ...(${gpuSandboxWait} ? ['      --wait  Wait until it is running'] : []), ...(${gpuSandboxIdempotency} ? ['      --idempotency-key string  Key that makes a retried request safe'] : [])].join('\\n'));
    process.exit(0);
  }
  process.stderr.write('unknown command "sandbox-gpu"\\n');
  process.exit(1);
}
if (args[0] === 'tunnel' && args[1] === 'run' && args.includes('--help')) {
  if (${tunnelRun}) {
    console.log('Connect to the relay and keep the tunnel up\\nUsage: telnyx-edge tunnel run [flags]\\n      --token string  Tunnel token');
    process.exit(0);
  }
  process.stderr.write('unknown command "run"\\n');
  process.exit(1);
}
if (args[0] === 'network' && args[1] === 'dns' && args[2] === 'create' && args.includes('--help')) {
  console.log(['Create a DNS server on a network', 'Usage: telnyx-edge network dns create <network> [flags]', ...(${networkDnsForwardZone} ? ['      --forward-zone stringArray  Zone forwarded to your own DNS'] : [])].join('\\n'));
  process.exit(0);
}
if (args[0] === 'network' && args[1] === 'dns' && args[2] === 'forward-zone' && args[3] === 'add' && args.includes('--help')) {
  console.log(['Add a forwarded zone', 'Usage: telnyx-edge network dns forward-zone add <name|id> <zone>=<ip>[,<ip>...]... [flags]', ...(${networkDnsForwardZoneAddWait} ? ['      --wait  Wait until the server is provisioned'] : [])].join('\\n'));
  process.exit(0);
}
if (args[0] === 'network' && args[1] === 'dns' && args[2] === 'forward-zone' && args[3] === 'remove' && args.includes('--help')) {
  console.log(['Remove a forwarded zone', 'Usage: telnyx-edge network dns forward-zone remove <name|id> <zone>... [flags]', ...(${networkDnsForwardZoneRemoveWait} ? ['      --wait  Wait until the server is provisioned'] : [])].join('\\n'));
  process.exit(0);
}
if (args[0] === 'network' && args[1] === 'route' && args[2] === 'add' && args.includes('--help')) {
  if (${privateNetworkTunnelRoutes}) {
    console.log('Add a route to a network with a CIDR\\nUsage: telnyx-edge network route add <network> <cidr> [flags]\\n      --tunnel string  Tunnel name or id');
    process.exit(0);
  }
  process.stderr.write('unknown command "add"\\n');
  process.exit(1);
}
if (args[0] === 'network' && args[1] === 'interface' && args[2] === 'create' && args.includes('--help')) {
  if (${wireguardIngress}) {
    console.log('Create a WireGuard Interface\\nUsage: telnyx-edge network interface create <network> [flags]\\n      --region string  Region code\\n      --wait  Wait until provisioned');
    process.exit(0);
  }
  process.stderr.write('unknown command "create"\\n');
  process.exit(1);
}
if (args[0] === 'network' && args[1] === 'peer' && args[2] === 'create' && args.includes('--help')) {
  if (${wireguardIngress}) {
    console.log('Write a wg-quick config\\nUsage: telnyx-edge network peer create <interface> <name> [flags]\\n      --config string  Where to write the config');
    process.exit(0);
  }
  process.stderr.write('unknown command "create"\\n');
  process.exit(1);
}
if (args[0] === 'network' && args[1] === 'router' && args[2] === 'create' && args.includes('--help')) {
  if (${tailscaleIngress}) {
    console.log('Create a Tailscale Subnet Router\\nUsage: telnyx-edge network router create <network> [flags]\\n      --region string\\n      --route stringArray\\n      --auth-key-file string\\n      --wait');
    process.exit(0);
  }
  process.stderr.write('unknown command "create"\\n');
  process.exit(1);
}
if (args[0] === 'storage' && args[1] === 'sqldb' && args[2] === 'import' && args.includes('--help')) {
  if (${sqlDatabaseImport}) {
    console.log('Restore a dump in batches up to 100 MiB\\nUsage: telnyx-edge storage sqldb import <database> (--file <path> | --from-export <export_id>) [flags]\\n      --file string\\n      --from-export string\\n      --yes');
    process.exit(0);
  }
  process.stderr.write('unknown command "import"\\n');
  process.exit(1);
}
if (args[0] === 'update' && args.includes('--help')) {
  if (${selfUpdate}) {
    console.log('Update to the latest release\\nUsage: telnyx-edge update [flags]\\n      --yes  Skip confirmation');
    process.exit(0);
  }
  process.stderr.write('unknown command "update"\\n');
  process.exit(1);
}
if (args.length === 1 && args[0] === '--help') {
  console.log(['Telnyx Edge CLI v0.5.0', '', 'Available Commands:', '  actors      Manage StatefulActor types', '  inspect     Show function details', '  auth        Authentication commands', '  ship        Ship a function', '  storage     Manage storage'].join('\\n'));
  process.exit(0);
}
if (args[0] === 'auth' && args[1] === 'status') {
  if ('${auth}' === 'none') {
    console.log(['API Endpoint: https://api.telnyx.com', '', 'Authentication Status: None', 'Status: ❌ Not authenticated'].join('\\n'));
    process.exit(0);
  }
  if ('${auth}' === 'unknown') {
    console.log('Authentication cache loaded; contact support for details');
    process.exit(0);
  }
  if ('${auth}' === 'expired_oauth') {
    console.log(['API Endpoint: https://api.telnyx.com', '', 'Authentication Status: OAuth 2.0', 'Status: ⚠️ Token expired - run telnyx-edge auth login to refresh'].join('\\n'));
    process.exit(0);
  }
  if ('${auth}' === 'oauth') {
    console.log(['API Endpoint: https://api.telnyx.com', '', 'Authentication Status: OAuth 2.0', 'Status: ✓ Authenticated'].join('\\n'));
    process.exit(0);
  }
  console.log(['API Endpoint: https://api.telnyx.com', '', 'Authentication Status: API Key', 'Status: ✓ Authenticated'].join('\\n'));
  process.exit(0);
}
if (args.length === 1 && args[0] === 'status') {
  if ('${rootStatus}' === 'pass') {
    console.log(['Telnyx Edge CLI Status Check', '✅ Config file OK', '✅ Reachable: https://api.telnyx.com (HTTP 200)', '✅ API key is valid', '', '✅ All checks passed - CLI is ready to use'].join('\\n'));
    process.exit(0);
  }
  if ('${rootStatus}' === 'unknown') {
    console.log('Status command completed');
    process.exit(0);
  }
  console.log(['Telnyx Edge CLI Status Check', '✅ Config file OK', '❌ Failed: Cannot reach https://api.telnyx.com', '', '❌ Some checks failed - please review the issues above'].join('\\n'));
  process.exit(0);
}
console.log('ok');
`,
  );
  chmodSync(fakeEdge, 0o755);
  return {
    argsLog,
    env: {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH}`,
      TELNYX_EDGE_PATH: fakeEdge,
      ...(config.argLog ? { EDGE_ARGS_LOG: argsLog } : {}),
    },
  };
}

function run(args: string[], env?: NodeJS.ProcessEnv): string {
  return execFileSync("npx", ["tsx", CLI, ...args], {
    encoding: "utf8",
    timeout: 30000,
    env: env ?? { ...process.env },
  });
}

function runError(args: string[], env?: NodeJS.ProcessEnv): string {
  try {
    run(args, env);
    assert.fail("expected command to fail");
  } catch (err: any) {
    return `${err?.stdout?.toString?.() ?? ""}${err?.stderr?.toString?.() ?? ""}`;
  }
}

describe("CLI — Edge Compute handoff", () => {
  it("help lists edge handoff commands", () => {
    const output = run(["help"]);
    assert.ok(output.includes("edge-doctor"));
    assert.ok(output.includes("setup-edge-mcp"));
    assert.ok(output.includes("setup-edge-webhook"));
  });

  it("capabilities JSON includes edge handoff and stateful actor entries", () => {
    const data = JSON.parse(run(["capabilities", "--json"]));
    const category = Object.keys(data.api_capabilities || {}).find((key) => key.includes("Edge Compute"));
    assert.ok(category);
    const commands = data.composite_commands.map((entry: any) => entry.name || entry.command || entry);
    assert.ok(commands.some((command: string) => command.includes("edge-doctor")));
    assert.ok(commands.some((command: string) => command.includes("setup-edge-mcp")));
    assert.ok(commands.some((command: string) => command.includes("setup-edge-webhook")));
    const actor = data.api_capabilities[category as string]
      .find((entry: { name: string }) => entry.name === "Stateful Actors");
    assert.ok(actor?.description.toLowerCase().includes("per-entity"));
  });

  it("edge-doctor requires positive auth and the root connectivity/status check", () => {
    const fake = withFakeEdgeCli({ auth: "api_key", rootStatus: "pass" });
    const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
    assert.equal(data.ready, true);
    assert.equal(data.telnyx_edge_installed, true);
    assert.equal(data.telnyx_edge_version, "v0.5.0");
    assert.equal(data.authenticated, true);
    assert.equal(data.auth_mode, "api_key");
    assert.equal(data.root_status_passed, true);
    assert.equal(data.api_key_auth_supported, true);
    assert.equal(data.new_func_from_dir_supported, true);
    assert.equal(data.secrets_add_supported, true);
    assert.equal(data.ship_supported, true);
    assert.equal(data.ship_status_supported, true);
    assert.equal(data.runtime_logs_supported, true);
    assert.equal(data.invocation_logs_supported, true);
    assert.equal(data.live_log_tail_supported, true);
    assert.equal(data.log_export_supported, true);
    assert.equal(data.function_metrics_supported, true);
    assert.equal(data.deployments_supported, true);
    assert.equal(data.stateful_actors_supported, true);
    assert.equal(data.inspect_supported, true);
    assert.equal(data.actor_instances_supported, true);
    assert.equal(data.actor_metrics_supported, true);
    assert.equal(data.reset_func_supported, true);
    assert.equal(data.noninteractive_confirmation_supported, true);
    assert.equal(data.types_supported, true);
    assert.equal(data.kv_storage_supported, true);
    assert.equal(data.kv_key_management_supported, true);
    assert.equal(data.sql_databases_supported, true);
    assert.equal(data.sql_bound_parameters_supported, true);
    assert.equal(data.sql_database_export_supported, true);
    assert.equal(data.sql_stdin_import_supported, true);
    assert.equal(data.custom_domains_supported, true);
    assert.equal(data.cpu_sandboxes_supported, true);
    assert.equal(data.cpu_sandbox_auto_resume_supported, true);
    assert.equal(data.cpu_template_logs_supported, true);
    assert.equal(data.cpu_sandbox_private_network_supported, true);
    assert.equal(data.gpu_sandboxes_supported, true);
    assert.equal(data.gpu_sandbox_idempotency_supported, true);
    assert.equal(data.tunnel_run_supported, true);
    assert.equal(data.private_network_tunnel_routes_supported, true);
    assert.equal(data.wireguard_ingress_supported, true);
    assert.equal(data.tailscale_ingress_supported, true);
    assert.equal(data.sql_database_import_supported, true);
    assert.equal(data.sql_database_region_supported, true);
    assert.equal(data.network_dns_forward_zones_supported, true);
    assert.equal(data.self_update_supported, true);
  });

  it("edge-doctor stays unready when root status exits zero but reports a failed check", () => {
    const fake = withFakeEdgeCli({ auth: "api_key", rootStatus: "fail" });
    const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
    assert.equal(data.authenticated, true);
    assert.equal(data.root_status_passed, false);
    assert.equal(data.ready, false);
    assert.ok(data.next_steps.some((step: string) => step.includes("telnyx-edge status")));
  });

  it("edge-doctor does not treat unknown auth output as authenticated", () => {
    const fake = withFakeEdgeCli({ auth: "unknown", rootStatus: "pass" });
    const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
    assert.equal(data.auth_mode, "unknown");
    assert.equal(data.authenticated, false);
    assert.equal(data.root_status_passed, true);
    assert.equal(data.ready, false);
  });

  it("edge-doctor rejects none and expired OAuth auth states", () => {
    for (const auth of ["none", "expired_oauth"] as const) {
      const fake = withFakeEdgeCli({ auth });
      const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
      assert.equal(data.authenticated, false);
      assert.equal(data.ready, false);
    }
  });

  it("edge-doctor probes inspect and actor instances instead of inferring from version", () => {
    const fake = withFakeEdgeCli({ auth: "api_key", inspect: false, actorInstances: false, argLog: true });
    const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
    assert.equal(data.telnyx_edge_version, "v0.5.0");
    assert.equal(data.inspect_supported, false);
    assert.equal(data.actor_instances_supported, false);
    const calls = readFileSync(fake.argsLog, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    assert.ok(calls.some((args) => JSON.stringify(args) === JSON.stringify(["inspect", "--help"])));
    assert.ok(calls.some((args) => JSON.stringify(args) === JSON.stringify(["actors", "instances", "--help"])));
  });

  it("edge-doctor probes optional capabilities conservatively instead of inferring from version", () => {
    const fake = withFakeEdgeCli({
      auth: "api_key",
      resetFunc: false,
      noninteractiveConfirmation: false,
      types: false,
      kvStorage: false,
      kvKeyManagement: false,
      sqlDatabases: false,
      shipStatusFunctionUsage: false,
      shipStatusLogs: false,
      runtimeLogsSince: false,
      invocationLogsType: false,
      liveLogTail: false,
      logExport: false,
      metrics: false,
      deployments: false,
      sqlParam: false,
      sqlParamJson: false,
      sqlDatabaseExport: false,
      sqlStdinImport: false,
      actorMetrics: false,
      argLog: true,
    });
    const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
    assert.equal(data.telnyx_edge_version, "v0.5.0");
    assert.equal(data.ready, true, "optional capabilities do not block the core handoff");
    assert.equal(data.ship_status_supported, false);
    assert.equal(data.runtime_logs_supported, false);
    assert.equal(data.invocation_logs_supported, false);
    assert.equal(data.live_log_tail_supported, false);
    assert.equal(data.log_export_supported, false);
    assert.equal(data.function_metrics_supported, false);
    assert.equal(data.deployments_supported, false);
    assert.equal(data.reset_func_supported, false);
    assert.equal(data.noninteractive_confirmation_supported, false);
    assert.equal(data.types_supported, false);
    assert.equal(data.kv_storage_supported, false);
    assert.equal(data.kv_key_management_supported, false);
    assert.equal(data.sql_databases_supported, false);
    assert.equal(data.sql_bound_parameters_supported, false);
    assert.equal(data.sql_database_export_supported, false);
    assert.equal(data.sql_stdin_import_supported, false);
    assert.equal(data.actor_metrics_supported, false);
    assert.ok(data.next_steps.some((step: string) => step.includes("Optional capabilities not detected")));
    const calls = readFileSync(fake.argsLog, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    for (const expected of [
      ["reset-func", "--help"],
      ["ship", "status", "--help"],
      ["logs", "--help"],
      ["log-export", "set", "--help"],
      ["metrics", "--help"],
      ["deployments", "--help"],
      ["delete-func", "--help"],
      ["secrets", "add", "--help"],
      ["types", "--help"],
      ["storage", "kv", "--help"],
      ["storage", "kv", "key", "--help"],
      ["storage", "sqldb", "execute", "--help"],
      ["storage", "sqldb", "export", "--help"],
      ["actors", "metrics", "--help"],
    ]) {
      assert.ok(calls.some((args) => JSON.stringify(args) === JSON.stringify(expected)), `missing probe ${expected.join(" ")}`);
    }
  });

  it("detects released CPU/GPU sandbox surfaces from their own help and keeps them optional", () => {
    const positive = withFakeEdgeCli({ auth: "api_key", argLog: true });
    const available = JSON.parse(run(["edge-doctor", "--json"], positive.env));
    assert.equal(available.ready, true);
    assert.equal(available.cpu_sandboxes_supported, true);
    assert.equal(available.cpu_template_logs_supported, true);
    assert.equal(available.gpu_sandboxes_supported, true);
    assert.equal(available.gpu_sandbox_idempotency_supported, true);
    assert.ok(available.checks.some((check: { name: string; ok: boolean }) => check.name === "CPU sandboxes" && check.ok));
    assert.ok(available.checks.some((check: { name: string; ok: boolean }) => check.name === "CPU template logs" && check.ok));
    assert.ok(available.next_steps.some((step: string) => step.includes("sandbox-cpu create --image docker.io/library/python:3.13-slim")));
    assert.ok(available.next_steps.some((step: string) => step.includes("sandbox-cpu template logs <id-or-name> --source build")));
    assert.ok(available.next_steps.some((step: string) => step.includes("sandbox-gpu create --image <ref> --gpu <TYPE[:COUNT]> --wait")));
    assert.ok(available.next_steps.some((step: string) => step.includes("--idempotency-key <key>")));
    const calls = readFileSync(positive.argsLog, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    for (const expected of [
      ["sandbox-cpu", "create", "--help"],
      ["sandbox-cpu", "template", "logs", "--help"],
      ["sandbox-gpu", "create", "--help"],
    ]) {
      assert.ok(calls.some((args) => JSON.stringify(args) === JSON.stringify(expected)), `missing probe ${expected.join(" ")}`);
    }

    for (const [config, capability] of [
      [{ cpuSandboxNoWait: false }, "cpu_sandboxes_supported"],
      [{ cpuTemplateLogsSource: false }, "cpu_template_logs_supported"],
      [{ cpuTemplateLogsFollow: false }, "cpu_template_logs_supported"],
      [{ gpuSandboxWait: false }, "gpu_sandboxes_supported"],
      [{ gpuSandboxIdempotency: false }, "gpu_sandbox_idempotency_supported"],
    ] as const) {
      const fake = withFakeEdgeCli({ auth: "api_key", ...config });
      const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
      assert.equal(data.ready, true, "sandbox freshness capabilities must not block core handoffs");
      assert.equal(data[capability], false, `partial help must not report ${capability} as supported`);
    }
  });

  it("detects v0.8 private networking, restore, tunnel, and update surfaces independently", () => {
    const positive = withFakeEdgeCli({ auth: "api_key", argLog: true });
    const available = JSON.parse(run(["edge-doctor", "--json"], positive.env));
    assert.equal(available.ready, true, "new discovery remains optional to core handoffs");
    for (const capability of [
      "cpu_sandbox_private_network_supported",
      "tunnel_run_supported",
      "private_network_tunnel_routes_supported",
      "wireguard_ingress_supported",
      "tailscale_ingress_supported",
      "sql_database_import_supported",
      "self_update_supported",
    ]) assert.equal(available[capability], true, capability);
    for (const step of [
      "sandbox-cpu create --image <ref> --private-network <network-uuid>",
      "tunnel run --token <tnl_token>",
      "network route add <network> <cidr> --tunnel <tunnel>",
      "network interface create <network> --region <region> --wait",
      "network router create <network> --region <region> --route <cidr> --auth-key-file <file> --wait",
      "storage sqldb import <database> --file ./database.sql --yes",
      "update --yes",
    ]) assert.ok(available.next_steps.some((step: string) => step.includes(step)), step);
    const calls = readFileSync(positive.argsLog, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    for (const expected of [
      ["sandbox-cpu", "create", "--help"], ["sandbox-cpu", "batch", "--help"],
      ["sandbox-cpu", "fork", "--help"], ["sandbox-cpu", "network", "set", "--help"],
      ["tunnel", "run", "--help"], ["network", "route", "add", "--help"],
      ["network", "interface", "create", "--help"], ["network", "peer", "create", "--help"],
      ["network", "router", "create", "--help"], ["storage", "sqldb", "import", "--help"], ["update", "--help"],
    ]) assert.ok(calls.some((args) => JSON.stringify(args) === JSON.stringify(expected)), `missing probe ${expected.join(" ")}`);

    for (const [config, capability] of [
      [{ cpuSandboxPrivateNetwork: false }, "cpu_sandbox_private_network_supported"],
      [{ tunnelRun: false }, "tunnel_run_supported"],
      [{ privateNetworkTunnelRoutes: false }, "private_network_tunnel_routes_supported"],
      [{ wireguardIngress: false }, "wireguard_ingress_supported"],
      [{ tailscaleIngress: false }, "tailscale_ingress_supported"],
      [{ sqlDatabaseImport: false }, "sql_database_import_supported"],
      [{ selfUpdate: false }, "self_update_supported"],
    ] as const) {
      const fake = withFakeEdgeCli({ auth: "api_key", ...config });
      const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
      assert.equal(data.ready, true, `${capability} must not block MCP/webhook handoffs`);
      assert.equal(data[capability], false, `partial or missing help must not report ${capability}`);
    }
  });

  it("detects v0.8.1 auto-resume, SQL regions, and DNS forward-zone surfaces independently", () => {
    const positive = withFakeEdgeCli({ auth: "api_key", argLog: true });
    const available = JSON.parse(run(["edge-doctor", "--json"], positive.env));
    assert.equal(available.ready, true, "v0.8.1 discovery remains optional to core handoffs");
    for (const capability of [
      "cpu_sandbox_auto_resume_supported",
      "sql_database_region_supported",
      "network_dns_forward_zones_supported",
    ]) assert.equal(available[capability], true, capability);
    for (const step of [
      "sandbox-cpu create --image <ref> --auto-resume",
      "storage sqldb create --name <name> --region <region>",
      "network dns create <network> --region <region> --forward-zone <zone>=<private-ip> --wait",
    ]) assert.ok(available.next_steps.some((candidate: string) => candidate.includes(step)), step);
    assert.ok(available.checks.some((check: { name: string; ok: boolean }) => check.name === "CPU sandbox auto-resume" && check.ok));
    assert.ok(available.checks.some((check: { name: string; ok: boolean }) => check.name === "SQL database region selection" && check.ok));
    assert.ok(available.checks.some((check: { name: string; ok: boolean }) => check.name === "Network DNS forward zones" && check.ok));
    const calls = readFileSync(positive.argsLog, "utf8").trim().split("\n").map((line: string) => JSON.parse(line));
    for (const expected of [
      ["sandbox-cpu", "create", "--help"], ["sandbox-cpu", "batch", "--help"], ["sandbox-cpu", "update", "--help"],
      ["storage", "sqldb", "create", "--help"],
      ["network", "dns", "create", "--help"], ["network", "dns", "forward-zone", "add", "--help"],
      ["network", "dns", "forward-zone", "remove", "--help"],
    ]) assert.ok(calls.some((args: string[]) => JSON.stringify(args) === JSON.stringify(expected)), `missing probe ${expected.join(" ")}`);

    for (const [config, capability, missing] of [
      [{ cpuSandboxAutoResume: false }, "cpu_sandbox_auto_resume_supported", "CPU sandbox auto-resume"],
      [{ cpuSandboxBatchAutoResume: false }, "cpu_sandbox_auto_resume_supported", "CPU sandbox auto-resume"],
      [{ cpuSandboxUpdateAutoResume: false }, "cpu_sandbox_auto_resume_supported", "CPU sandbox auto-resume"],
      [{ sqlDatabaseRegion: false }, "sql_database_region_supported", "SQL database region selection"],
      [{ networkDnsForwardZone: false }, "network_dns_forward_zones_supported", "Network DNS forward zones"],
      [{ networkDnsForwardZoneAddWait: false }, "network_dns_forward_zones_supported", "Network DNS forward zones"],
      [{ networkDnsForwardZoneRemoveWait: false }, "network_dns_forward_zones_supported", "Network DNS forward zones"],
    ] as const) {
      const fake = withFakeEdgeCli({ auth: "api_key", ...config });
      const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
      assert.equal(data.ready, true, `${capability} must not block MCP/webhook handoffs`);
      assert.equal(data[capability], false, `partial or missing help must not report ${capability}`);
      assert.ok(data.next_steps.some((step: string) => step.includes("Optional capabilities not detected") && step.includes(missing)));
    }
  });

  it("requires function usage and --logs on the ship status help surface", () => {
    for (const config of [
      { shipStatusFunctionUsage: false },
      { shipStatusLogs: false },
    ]) {
      const fake = withFakeEdgeCli({ auth: "api_key", ...config, argLog: true });
      const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
      assert.equal(data.ready, true, "ship diagnostics remain optional for setup handoffs");
      assert.equal(data.ship_supported, true, "the existing ship compatibility field is unchanged");
      assert.equal(data.ship_status_supported, false);
      assert.ok(data.next_steps.some((step: string) => step.includes("ship status <function> --logs diagnostics")));
      const calls = readFileSync(fake.argsLog, "utf8").trim().split("\n").map((line) => JSON.parse(line));
      assert.ok(calls.some((args) => JSON.stringify(args) === JSON.stringify(["ship", "status", "--help"])));
    }
  });

  it("detects only the released runtime-log help surface", () => {
    const positive = withFakeEdgeCli({ auth: "api_key", argLog: true });
    const available = JSON.parse(run(["edge-doctor", "--json"], positive.env));
    assert.equal(available.ready, true);
    assert.equal(available.runtime_logs_supported, true);
    assert.ok(available.checks.some((check: { name: string; ok: boolean }) =>
      check.name === "Function runtime logs" && check.ok));
    assert.ok(available.next_steps.some((step: string) =>
      step.includes("telnyx-edge logs <function-name> --since 10m --last 200")));
    const calls = readFileSync(positive.argsLog, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    assert.ok(calls.some((args) => JSON.stringify(args) === JSON.stringify(["logs", "--help"])));

    for (const config of [
      { runtimeLogsFunctionUsage: false },
      { runtimeLogsSince: false },
      { runtimeLogsLast: false },
      { runtimeLogsJson: false },
    ]) {
      const fake = withFakeEdgeCli({ auth: "api_key", ...config });
      const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
      assert.equal(data.ready, true, "runtime logs must remain optional for setup handoffs");
      assert.equal(data.runtime_logs_supported, false);
      assert.ok(data.next_steps.some((step: string) => step.includes("runtime logs")));
    }
  });

  it("requires complete v0.5.3 live-tail and OTLP export help plus current actor metrics help", () => {
    const positive = withFakeEdgeCli({ auth: "api_key", argLog: true });
    const available = JSON.parse(run(["edge-doctor", "--json"], positive.env));
    assert.equal(available.ready, true);
    assert.equal(available.live_log_tail_supported, true);
    assert.equal(available.log_export_supported, true);
    assert.equal(available.actor_metrics_supported, true);
    assert.ok(available.checks.some((check: { name: string; ok: boolean }) =>
      check.name === "Live log tail" && check.ok));
    assert.ok(available.checks.some((check: { name: string; ok: boolean }) =>
      check.name === "OTLP log export" && check.ok));
    assert.ok(available.checks.some((check: { name: string; ok: boolean }) =>
      check.name === "Actor metrics supported" && check.ok));
    assert.ok(available.next_steps.some((step: string) =>
      step.includes("logs <function-name> --tail")));
    assert.ok(available.next_steps.some((step: string) =>
      step.includes("log-export set <function-name> --endpoint https://<otlp-endpoint>")));
    assert.ok(available.next_steps.some((step: string) =>
      step.includes("actors metrics <type> --since 24h")));
    const calls = readFileSync(positive.argsLog, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    for (const expected of [
      ["logs", "--help"],
      ["log-export", "set", "--help"],
      ["log-export", "get", "--help"],
      ["log-export", "delete", "--help"],
      ["actors", "metrics", "--help"],
    ]) {
      assert.ok(calls.some((args) => JSON.stringify(args) === JSON.stringify(expected)), `missing probe ${expected.join(" ")}`);
    }

    const incomplete: Array<[FakeEdgeOptions, string, string]> = [
      [{ liveLogTail: false }, "live_log_tail_supported", "logs <function-name> --tail"],
      [{ logExport: false }, "log_export_supported", "log-export set <function-name>"],
      [{ logExportEndpoint: false }, "log_export_supported", "log-export set <function-name>"],
      [{ logExportHeader: false }, "log_export_supported", "log-export set <function-name>"],
      [{ logExportRuntime: false }, "log_export_supported", "log-export set <function-name>"],
      [{ logExportInvocations: false }, "log_export_supported", "log-export set <function-name>"],
      [{ logExportGetJson: false }, "log_export_supported", "log-export set <function-name>"],
      [{ logExportDeleteYes: false }, "log_export_supported", "log-export set <function-name>"],
      [{ actorMetrics: false }, "actor_metrics_supported", "actors metrics <type>"],
      [{ actorMetricsTypeUsage: false }, "actor_metrics_supported", "actors metrics <type>"],
      [{ actorMetricsSince: false }, "actor_metrics_supported", "actors metrics <type>"],
      [{ actorMetricsJson: false }, "actor_metrics_supported", "actors metrics <type>"],
    ];
    for (const [config, capability, suggestion] of incomplete) {
      const fake = withFakeEdgeCli({ auth: "api_key", ...config });
      const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
      assert.equal(data.ready, true, "freshness capabilities remain optional for setup handoffs");
      assert.equal(data[capability], false, `partial help must not report ${capability} as supported`);
      assert.ok(!data.next_steps.some((step: string) => step.includes(suggestion)));
    }
  });

  it("requires complete v0.5.2 observability and deployment-history help surfaces", () => {
    const positive = withFakeEdgeCli({ auth: "api_key", argLog: true });
    const available = JSON.parse(run(["edge-doctor", "--json"], positive.env));
    assert.equal(available.ready, true);
    assert.equal(available.invocation_logs_supported, true);
    assert.equal(available.function_metrics_supported, true);
    assert.equal(available.deployments_supported, true);
    assert.ok(available.next_steps.some((step: string) =>
      step.includes("logs <function-name> --type invocations --since 10m --last 200")));
    assert.ok(available.next_steps.some((step: string) =>
      step.includes("metrics <function-name> --since 24h")));
    assert.ok(available.next_steps.some((step: string) =>
      step.includes("deployments <function-name>")));
    const calls = readFileSync(positive.argsLog, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    for (const expected of [["logs", "--help"], ["metrics", "--help"], ["deployments", "--help"]]) {
      assert.ok(calls.some((args) => JSON.stringify(args) === JSON.stringify(expected)), `missing probe ${expected.join(" ")}`);
    }

    const incomplete = [
      [{ invocationLogsType: false }, "invocation_logs_supported", "logs <function-name> --type invocations"],
      [{ invocationLogsRuntime: false }, "invocation_logs_supported", "logs <function-name> --type invocations"],
      [{ invocationLogsInvocations: false }, "invocation_logs_supported", "logs <function-name> --type invocations"],
      [{ runtimeLogsSince: false }, "invocation_logs_supported", "logs <function-name> --type invocations"],
      [{ runtimeLogsLast: false }, "invocation_logs_supported", "logs <function-name> --type invocations"],
      [{ metrics: false }, "function_metrics_supported", "metrics <function-name>"],
      [{ metricsFunctionUsage: false }, "function_metrics_supported", "metrics <function-name>"],
      [{ metricsSince: false }, "function_metrics_supported", "metrics <function-name>"],
      [{ metricsErrors: false }, "function_metrics_supported", "metrics <function-name>"],
      [{ metricsJson: false }, "function_metrics_supported", "metrics <function-name>"],
      [{ deployments: false }, "deployments_supported", "deployments <function-name>"],
      [{ deploymentsFunctionUsage: false }, "deployments_supported", "deployments <function-name>"],
      [{ deploymentsJson: false }, "deployments_supported", "deployments <function-name>"],
      [{ deploymentsFailureReason: false }, "deployments_supported", "deployments <function-name>"],
    ] as const;
    for (const [config, capability, suggestion] of incomplete) {
      const fake = withFakeEdgeCli({ auth: "api_key", ...config });
      const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
      assert.equal(data.ready, true, "v0.5.2 observability remains optional for setup handoffs");
      assert.equal(data[capability], false, `partial help must not report ${capability} as supported`);
      assert.ok(!data.next_steps.some((step: string) => step.includes(suggestion)));
    }
  });

  it("requires complete SQL export and standard-input help surfaces", () => {
    const positive = withFakeEdgeCli({ auth: "api_key", argLog: true });
    const available = JSON.parse(run(["edge-doctor", "--json"], positive.env));
    assert.equal(available.ready, true);
    assert.equal(available.sql_database_export_supported, true);
    assert.equal(available.sql_stdin_import_supported, true);
    assert.ok(available.next_steps.some((step: string) =>
      step.includes("storage sqldb export <source-database> --remote --output - | telnyx-edge storage sqldb execute <destination-database> --remote --file -")));
    const calls = readFileSync(positive.argsLog, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    assert.ok(calls.some((args) => JSON.stringify(args) === JSON.stringify(["storage", "sqldb", "export", "--help"])));
    assert.ok(calls.some((args) => JSON.stringify(args) === JSON.stringify(["storage", "sqldb", "execute", "--help"])));

    for (const [config, exportSupported, stdinSupported] of [
      [{ sqlDatabaseExport: false }, false, true],
      [{ sqlDatabaseExportNoSchema: false }, false, true],
      [{ sqlDatabaseExportStdout: false }, false, true],
      [{ sqlStdinImport: false }, true, false],
    ] as const) {
      const fake = withFakeEdgeCli({ auth: "api_key", ...config });
      const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
      assert.equal(data.ready, true, "SQL export/import must remain optional for setup handoffs");
      assert.equal(data.sql_database_export_supported, exportSupported);
      assert.equal(data.sql_stdin_import_supported, stdinSupported);
      assert.equal(data.next_steps.some((step: string) => step.includes('--output - |')), exportSupported && stdinSupported);
    }
  });

  it("requires both SQL parameter flags without changing SQL or handoff compatibility", () => {
    for (const config of [
      { sqlParam: false },
      { sqlParamJson: false },
    ]) {
      const fake = withFakeEdgeCli({ auth: "api_key", ...config });
      const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
      assert.equal(data.ready, true, "bound SQL parameters remain optional for setup handoffs");
      assert.equal(data.sql_databases_supported, true, "the existing SQL compatibility field is unchanged");
      assert.equal(data.sql_bound_parameters_supported, false);
      assert.ok(data.next_steps.some((step: string) => step.includes("SQL --param/--param-json bindings")));
    }
  });

  it("detects the complete v0.5.0 custom-domain help surfaces", () => {
    const fake = withFakeEdgeCli({ auth: "api_key", argLog: true });
    const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
    assert.equal(data.ready, true);
    assert.equal(data.custom_domains_supported, true);
    assert.ok(data.checks.some((check: { name: string; ok: boolean }) =>
      check.name === "Custom domains" && check.ok));
    assert.ok(data.next_steps.some((step: string) => step.includes("telnyx-edge domains add")));
    const calls = readFileSync(fake.argsLog, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    for (const expected of [
      ["domains", "--help"],
      ["domains", "cert", "upload", "--help"],
      ["domains", "delete", "--help"],
    ]) {
      assert.ok(calls.some((args) => JSON.stringify(args) === JSON.stringify(expected)), `missing probe ${expected.join(" ")}`);
    }
  });

  it("rejects partial custom-domain help without affecting core handoff readiness", () => {
    const allCommands: NonNullable<FakeEdgeOptions["customDomainCommands"]> = ["add", "verify", "list", "delete", "cert"];
    const partialConfigs: FakeEdgeOptions[] = [
      ...allCommands.map((missing) => ({
        customDomainCommands: allCommands.filter((command) => command !== missing),
      })),
      { customDomainCertUpload: false },
      { customDomainCertFlag: false },
      { customDomainKeyFlag: false },
      { customDomainDeleteYes: false },
    ];
    for (const config of partialConfigs) {
      const fake = withFakeEdgeCli({ auth: "api_key", ...config });
      const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
      assert.equal(data.ready, true, "custom domains must remain optional for setup handoffs");
      assert.equal(data.custom_domains_supported, false);
      assert.ok(data.next_steps.some((step: string) =>
        step.includes("Optional capabilities not detected") && step.includes("custom domains")));
    }
  });

  it("detects types support from the documented manifest wording", () => {
    const fake = withFakeEdgeCli({
      typesHelp: "Generate types for your environment from the manifest in TypeScript (telnyx-env.d.ts)",
    });
    const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
    assert.equal(data.types_supported, true);
  });

  it("rejects generic TypeScript help without a types-generation indicator", () => {
    const fake = withFakeEdgeCli({
      typesHelp: "Compile JavaScript modules; TypeScript projects are supported",
    });
    const data = JSON.parse(run(["edge-doctor", "--json"], fake.env));
    assert.equal(data.types_supported, false);
  });

  it("probes reset-func --yes independently from delete-func --yes", () => {
    const deleteOnly = withFakeEdgeCli({
      resetFunc: true,
      resetNoninteractiveConfirmation: false,
      noninteractiveConfirmation: true,
    });
    const withoutResetYes = JSON.parse(run(["edge-doctor", "--json"], deleteOnly.env));
    assert.equal(withoutResetYes.noninteractive_confirmation_supported, true);
    assert.equal(withoutResetYes.reset_func_noninteractive_confirmation_supported, false);
    assert.ok(withoutResetYes.next_steps.some((step: string) => step.includes("reset-func <function-name>")));
    assert.ok(!withoutResetYes.next_steps.some((step: string) => step.includes("reset-func <function-name> --yes")));

    const resetOnly = withFakeEdgeCli({
      resetFunc: true,
      resetNoninteractiveConfirmation: true,
      noninteractiveConfirmation: false,
    });
    const withResetYes = JSON.parse(run(["edge-doctor", "--json"], resetOnly.env));
    assert.equal(withResetYes.noninteractive_confirmation_supported, false);
    assert.equal(withResetYes.reset_func_noninteractive_confirmation_supported, true);
    const resetStep = withResetYes.next_steps.find((step: string) => step.includes("reset-func <function-name> --yes"));
    assert.ok(resetStep);
    const resetCommand = resetStep.slice(resetStep.indexOf(": ") + 2);
    assert.doesNotMatch(resetCommand, /\([^)]*\)/, "copyable reset command must not contain inline annotations");
    assert.doesNotThrow(() => execFileSync("/bin/sh", ["-n", "-c", resetCommand]));
  });

  it("requires every capability emitted by setup handoffs", () => {
    for (const missing of ["newFuncFromDir", "secretsAdd", "ship"] as const) {
      const fake = withFakeEdgeCli({ auth: "api_key", [missing]: false });
      const doctor = JSON.parse(run(["edge-doctor", "--json"], fake.env));
      assert.equal(doctor.authenticated, true);
      assert.equal(doctor.root_status_passed, true);
      assert.equal(doctor.ready, false);
      assert.ok(doctor.next_steps.some((step: string) => step.includes("Upgrade telnyx-edge")));
      for (const command of ["setup-edge-mcp", "setup-edge-webhook"]) {
        const data = JSON.parse(run([command, "--json"], fake.env));
        assert.equal(data.ready, false, `${command} must reject missing ${missing}`);
        assert.equal(data.root_status_passed, true);
        assert.equal(data[missing === "newFuncFromDir" ? "new_func_from_dir_supported" : missing === "secretsAdd" ? "secrets_add_supported" : "ship_supported"], false);
        assert.ok(data.next_steps.some((step: string) => step.includes("Upgrade telnyx-edge")));
      }
    }
  });

  it("setup handoffs require the root status success marker", () => {
    const fake = withFakeEdgeCli({ auth: "api_key", rootStatus: "fail" });
    for (const command of ["setup-edge-mcp", "setup-edge-webhook"]) {
      const data = JSON.parse(run([command, "--json"], fake.env));
      assert.equal(data.authenticated, true);
      assert.equal(data.root_status_passed, false);
      assert.equal(data.ready, false);
      assert.ok(data.next_steps.some((step: string) => step.includes("telnyx-edge status")));
    }
  });

  it("setup-edge-mcp emits a repository-aware secure build/deploy/inspect flow", () => {
    const fake = withFakeEdgeCli("api_key");
    const output = run(["setup-edge-mcp", "--json", "--name", "demo-mcp"], {
      ...fake.env,
      SHARED_SECRET: "must-not-appear-in-output",
    });
    const data = JSON.parse(output);
    assert.equal(data.ready, true);
    assert.equal(data.telnyx_edge_installed, true);
    assert.equal(data.root_status_passed, true);
    assert.equal(data.new_func_from_dir_supported, true);
    assert.equal(data.secrets_add_supported, true);
    assert.equal(data.ship_supported, true);
    assert.equal(data.inspect_supported, true);
    assert.equal(data.actor_instances_supported, true);
    assert.equal(data.source_repo, "https://github.com/team-telnyx/edge-compute.git");
    assert.equal(data.source_path, "examples/ts/mcp-server");
    assert.ok(data.deploy_command.includes("git clone --depth 1"));
    assert.ok(data.deploy_command.includes("npm install"));
    assert.ok(data.deploy_command.includes("npm run build"));
    assert.ok(data.deploy_command.includes('secrets add TELNYX_API_KEY "$TELNYX_API_KEY"'));
    assert.ok(data.deploy_command.includes('secrets add SHARED_SECRET "$SHARED_SECRET"'));
    assert.ok(data.deploy_command.includes("telnyx-edge ship"));
    assert.ok(data.deploy_command.includes("telnyx-edge inspect demo-mcp"));
    assert.ok(!data.deploy_command.includes("<your-api-key>"));
    assert.ok(data.next_steps.some((step: string) => step.includes("Authorization: Bearer $SHARED_SECRET")));
    assert.ok(!data.next_steps.some((step: string) => step.includes("Bearer ***")));
    assert.ok(!output.includes("must-not-appear-in-output"));
  });

  it("setup-edge-webhook emits a repository-aware HMAC-secured deploy/inspect flow", () => {
    const fake = withFakeEdgeCli("api_key");
    const data = JSON.parse(run(["setup-edge-webhook", "--json", "--name", "demo-webhook"], fake.env));
    assert.equal(data.ready, true);
    assert.equal(data.source_path, "examples/js/webhook-receiver");
    assert.ok(data.deploy_command.includes("git clone --depth 1"));
    assert.ok(data.deploy_command.includes('secrets add WEBHOOK_SECRET "$WEBHOOK_SECRET"'));
    assert.ok(data.deploy_command.includes("telnyx-edge ship"));
    assert.ok(data.deploy_command.includes("telnyx-edge inspect demo-webhook"));
    assert.ok(data.notes.some((note: string) => note.includes("HMAC-SHA256")));
    assert.ok(data.next_steps.some((step: string) => step.includes("HMAC-sign")));
  });

  it("setup handoffs omit inspect from executable flows when the authenticated CLI does not support it", () => {
    const fake = withFakeEdgeCli({ auth: "api_key", inspect: false });
    for (const [command, name] of [
      ["setup-edge-mcp", "demo-mcp"],
      ["setup-edge-webhook", "demo-webhook"],
    ]) {
      const data = JSON.parse(run([command, "--json", "--name", name], fake.env));
      assert.equal(data.authenticated, true);
      assert.equal(data.ready, true);
      assert.equal(data.inspect_supported, false);
      assert.ok(data.deploy_command.includes("telnyx-edge ship"));
      assert.ok(!data.deploy_command.includes("telnyx-edge inspect"));
      assert.ok(!data.setup_commands.some((step: string) => step.includes("telnyx-edge inspect")));
    }
  });

  it("setup handoffs conservatively reject unknown auth output", () => {
    const fake = withFakeEdgeCli({ auth: "unknown" });
    for (const command of ["setup-edge-mcp", "setup-edge-webhook"]) {
      const data = JSON.parse(run([command, "--json"], fake.env));
      assert.equal(data.authenticated, false);
      assert.equal(data.auth_mode, "unknown");
      assert.equal(data.ready, false);
    }
  });

  it("validates Edge function names before building shell commands", () => {
    const fake = withFakeEdgeCli("api_key");
    const leadingDash = runError(["setup-edge-mcp", "--json", "--name", "-bad"], fake.env);
    assert.match(leadingDash, /Invalid Edge function name/);
    const injection = runError(["setup-edge-webhook", "--json", "--name", "bad;touch-pwned"], fake.env);
    assert.match(injection, /Invalid Edge function name/);
    const tooLong = runError(["setup-edge-mcp", "--json", "--name", "a".repeat(65)], fake.env);
    assert.match(tooLong, /1–64/);
  });
});
