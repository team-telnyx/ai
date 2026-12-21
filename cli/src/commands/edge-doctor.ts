/**
 * telnyx-agent edge-doctor — Validate local Edge Compute prerequisites.
 *
 * Thin handoff only: this does not deploy or manage Edge Compute directly.
 */

import { outputJson, printError, printSuccess, printWarning } from "../utils/output.ts";
import {
  getEdgeAuthStatus,
  getEdgeHelp,
  getEdgeRootStatus,
  getEdgeVersion,
  supportsActorMetrics,
  supportsActorInstances,
  supportsApiKeyAuth,
  supportsCustomDomains,
  supportsCpuSandboxes,
  supportsCpuSandboxAutoResume,
  supportsCpuSandboxPrivateNetwork,
  supportsCpuTemplateLogs,
  supportsDeployments,
  supportsFunctionMetrics,
  supportsGpuSandboxes,
  supportsGpuSandboxIdempotency,
  supportsInspect,
  supportsInvocationLogs,
  supportsKvKeyManagement,
  supportsKvStorage,
  supportsNewFuncFromDir,
  supportsNetworkDnsForwardZones,
  supportsNonInteractiveConfirmation,
  supportsResetFunc,
  supportsResetFuncNonInteractiveConfirmation,
  supportsRuntimeLogs,
  supportsLiveLogTail,
  supportsLogExport,
  supportsSecretsAdd,
  supportsShip,
  supportsShipStatus,
  supportsSqlBoundParameters,
  supportsSqlDatabaseExport,
  supportsSqlDatabaseImport,
  supportsSqlDatabaseRegion,
  supportsSqlDatabases,
  supportsSqlStdinImport,
  supportsStatefulActors,
  supportsSelfUpdate,
  supportsTailscaleIngress,
  supportsTunnelRun,
  supportsTypes,
  supportsPrivateNetworkTunnelRoutes,
  supportsWireGuardIngress,
} from "../edge-cli.ts";

interface EdgeDoctorResult {
  ready: boolean;
  telnyx_edge_installed: boolean;
  telnyx_edge_version: string | null;
  authenticated: boolean;
  auth_mode: "api_key" | "oauth" | "none" | "unknown";
  root_status_passed: boolean;
  api_key_auth_supported: boolean;
  new_func_from_dir_supported: boolean;
  secrets_add_supported: boolean;
  ship_supported: boolean;
  ship_status_supported: boolean;
  runtime_logs_supported: boolean;
  invocation_logs_supported: boolean;
  live_log_tail_supported: boolean;
  log_export_supported: boolean;
  function_metrics_supported: boolean;
  deployments_supported: boolean;
  stateful_actors_supported: boolean;
  inspect_supported: boolean;
  actor_instances_supported: boolean;
  actor_metrics_supported: boolean;
  reset_func_supported: boolean;
  reset_func_noninteractive_confirmation_supported: boolean;
  noninteractive_confirmation_supported: boolean;
  types_supported: boolean;
  kv_storage_supported: boolean;
  kv_key_management_supported: boolean;
  sql_databases_supported: boolean;
  sql_bound_parameters_supported: boolean;
  sql_database_export_supported: boolean;
  sql_stdin_import_supported: boolean;
  custom_domains_supported: boolean;
  cpu_sandboxes_supported: boolean;
  cpu_sandbox_auto_resume_supported: boolean;
  cpu_template_logs_supported: boolean;
  cpu_sandbox_private_network_supported: boolean;
  gpu_sandboxes_supported: boolean;
  gpu_sandbox_idempotency_supported: boolean;
  tunnel_run_supported: boolean;
  private_network_tunnel_routes_supported: boolean;
  wireguard_ingress_supported: boolean;
  tailscale_ingress_supported: boolean;
  sql_database_import_supported: boolean;
  sql_database_region_supported: boolean;
  network_dns_forward_zones_supported: boolean;
  self_update_supported: boolean;
  checks: Array<{ name: string; ok: boolean; detail: string }>;
  next_steps: string[];
}

export async function edgeDoctorCommand(flags: Record<string, string | boolean>): Promise<void> {
  const jsonOutput = flags.json === true;
  const checks: EdgeDoctorResult["checks"] = [];
  let installed = false;
  let version: string | null = null;
  let authenticated = false;
  let authMode: EdgeDoctorResult["auth_mode"] = "none";
  let rootStatusPassed = false;
  let apiKeyAuthSupported = false;
  let newFuncFromDirSupported = false;
  let secretsAddSupported = false;
  let shipSupported = false;
  let shipStatusSupported = false;
  let runtimeLogsSupported = false;
  let invocationLogsSupported = false;
  let liveLogTailSupported = false;
  let logExportSupported = false;
  let functionMetricsSupported = false;
  let deploymentsSupported = false;
  let statefulActorsSupported = false;
  let inspectSupported = false;
  let actorInstancesSupported = false;
  let actorMetricsSupported = false;
  let resetFuncSupported = false;
  let resetFuncNoninteractiveConfirmationSupported = false;
  let noninteractiveConfirmationSupported = false;
  let typesSupported = false;
  let kvStorageSupported = false;
  let kvKeyManagementSupported = false;
  let sqlDatabasesSupported = false;
  let sqlBoundParametersSupported = false;
  let sqlDatabaseExportSupported = false;
  let sqlStdinImportSupported = false;
  let customDomainsSupported = false;
  let cpuSandboxesSupported = false;
  let cpuSandboxAutoResumeSupported = false;
  let cpuTemplateLogsSupported = false;
  let cpuSandboxPrivateNetworkSupported = false;
  let gpuSandboxesSupported = false;
  let gpuSandboxIdempotencySupported = false;
  let tunnelRunSupported = false;
  let privateNetworkTunnelRoutesSupported = false;
  let wireGuardIngressSupported = false;
  let tailscaleIngressSupported = false;
  let sqlDatabaseImportSupported = false;
  let sqlDatabaseRegionSupported = false;
  let networkDnsForwardZonesSupported = false;
  let selfUpdateSupported = false;

  try {
    getEdgeHelp();
    installed = true;
    version = getEdgeVersion();
    checks.push({
      name: "telnyx-edge installed",
      ok: true,
      detail: version ?? "installed (version unavailable)",
    });
  } catch (err: any) {
    const detail = err?.code === "ENOENT"
      ? "telnyx-edge not found on PATH"
      : (err?.stderr?.toString?.() || err?.message || "failed to execute telnyx-edge");
    checks.push({ name: "telnyx-edge installed", ok: false, detail });
  }

  if (installed) {
    apiKeyAuthSupported = supportsApiKeyAuth();
    newFuncFromDirSupported = supportsNewFuncFromDir();
    secretsAddSupported = supportsSecretsAdd();
    shipSupported = supportsShip();
    shipStatusSupported = supportsShipStatus();
    runtimeLogsSupported = supportsRuntimeLogs();
    invocationLogsSupported = supportsInvocationLogs();
    liveLogTailSupported = supportsLiveLogTail();
    logExportSupported = supportsLogExport();
    functionMetricsSupported = supportsFunctionMetrics();
    deploymentsSupported = supportsDeployments();
    statefulActorsSupported = supportsStatefulActors();
    inspectSupported = supportsInspect();
    actorInstancesSupported = supportsActorInstances();
    actorMetricsSupported = supportsActorMetrics();
    resetFuncSupported = supportsResetFunc();
    resetFuncNoninteractiveConfirmationSupported = supportsResetFuncNonInteractiveConfirmation();
    noninteractiveConfirmationSupported = supportsNonInteractiveConfirmation();
    typesSupported = supportsTypes();
    kvStorageSupported = supportsKvStorage();
    kvKeyManagementSupported = supportsKvKeyManagement();
    sqlDatabasesSupported = supportsSqlDatabases();
    sqlBoundParametersSupported = supportsSqlBoundParameters();
    sqlDatabaseExportSupported = supportsSqlDatabaseExport();
    sqlStdinImportSupported = supportsSqlStdinImport();
    customDomainsSupported = supportsCustomDomains();
    cpuSandboxesSupported = supportsCpuSandboxes();
    cpuSandboxAutoResumeSupported = supportsCpuSandboxAutoResume();
    cpuTemplateLogsSupported = supportsCpuTemplateLogs();
    cpuSandboxPrivateNetworkSupported = supportsCpuSandboxPrivateNetwork();
    gpuSandboxesSupported = supportsGpuSandboxes();
    gpuSandboxIdempotencySupported = supportsGpuSandboxIdempotency();
    tunnelRunSupported = supportsTunnelRun();
    privateNetworkTunnelRoutesSupported = supportsPrivateNetworkTunnelRoutes();
    wireGuardIngressSupported = supportsWireGuardIngress();
    tailscaleIngressSupported = supportsTailscaleIngress();
    sqlDatabaseImportSupported = supportsSqlDatabaseImport();
    sqlDatabaseRegionSupported = supportsSqlDatabaseRegion();
    networkDnsForwardZonesSupported = supportsNetworkDnsForwardZones();
    selfUpdateSupported = supportsSelfUpdate();

    checks.push({
      name: "API-key auth supported",
      ok: apiKeyAuthSupported,
      detail: apiKeyAuthSupported ? "auth api-key set is available" : "no auth api-key set support detected",
    });
    checks.push({
      name: "Source-directory scaffolding",
      ok: newFuncFromDirSupported,
      detail: newFuncFromDirSupported
        ? "new-func --from-dir is available"
        : "new-func --from-dir was not detected; setup handoffs cannot scaffold their examples",
    });
    checks.push({
      name: "Secret writes",
      ok: secretsAddSupported,
      detail: secretsAddSupported
        ? "secrets add <key> <value> is available"
        : "secrets add <key> <value> was not detected; setup handoffs cannot install runtime secrets",
    });
    checks.push({
      name: "Function shipping",
      ok: shipSupported,
      detail: shipSupported ? "ship is available" : "ship --help capability was not detected",
    });
    checks.push({
      name: "Ship failure diagnostics",
      ok: shipStatusSupported,
      detail: shipStatusSupported
        ? "ship status <function> --logs is available"
        : "ship status --help did not advertise both <function> usage and --logs",
    });
    checks.push({
      name: "Function runtime logs",
      ok: runtimeLogsSupported,
      detail: runtimeLogsSupported
        ? "logs <function> supports --since, --last, and --json"
        : "logs --help did not advertise <function> usage with --since, --last, and --json",
    });
    checks.push({
      name: "Function invocation logs",
      ok: invocationLogsSupported,
      detail: invocationLogsSupported
        ? "logs <function> supports --type runtime and invocations"
        : "logs --help did not advertise both runtime and invocations log streams",
    });
    checks.push({
      name: "Live log tail",
      ok: liveLogTailSupported,
      detail: liveLogTailSupported
        ? "logs <function> --tail is available"
        : "logs --help did not advertise <function> usage with --tail",
    });
    checks.push({
      name: "OTLP log export",
      ok: logExportSupported,
      detail: logExportSupported
        ? "log-export set/get/delete supports endpoint, headers, log types, JSON reads, and non-interactive deletion"
        : "log-export help did not advertise the complete set/get/delete OTLP configuration lifecycle",
    });
    checks.push({
      name: "Function metrics",
      ok: functionMetricsSupported,
      detail: functionMetricsSupported
        ? "metrics <function> supports --since, --errors, and --json"
        : "metrics --help did not advertise <function> usage with --since, --errors, and --json",
    });
    checks.push({
      name: "Deployment history",
      ok: deploymentsSupported,
      detail: deploymentsSupported
        ? "deployments <function> reports failure reasons and supports --json"
        : "deployments --help did not advertise <function> usage, failure reasons, and --json",
    });
    checks.push({
      name: "Stateful actors supported",
      ok: statefulActorsSupported,
      detail: statefulActorsSupported
        ? "new-func --actor is available"
        : "new-func --actor was not detected",
    });
    checks.push({
      name: "Function inspect supported",
      ok: inspectSupported,
      detail: inspectSupported ? "inspect <function> is available" : "inspect --help capability not detected",
    });
    checks.push({
      name: "Actor instances supported",
      ok: actorInstancesSupported,
      detail: actorInstancesSupported
        ? "actors instances <type> is available"
        : "actors instances --help capability not detected",
    });
    checks.push({
      name: "Actor metrics supported",
      ok: actorMetricsSupported,
      detail: actorMetricsSupported
        ? "actors metrics <type> supports --since and --json"
        : "actors metrics --help did not advertise <type> usage with --since and --json",
    });
    checks.push({
      name: "Failed-function reset",
      ok: resetFuncSupported,
      detail: resetFuncSupported ? "reset-func <function-name> is available" : "reset-func --help capability not detected",
    });
    checks.push({
      name: "Non-interactive failed-function reset",
      ok: resetFuncNoninteractiveConfirmationSupported,
      detail: resetFuncNoninteractiveConfirmationSupported
        ? "reset-func --yes is available for scripts and CI"
        : "reset-func --help did not advertise --yes confirmation bypass",
    });
    checks.push({
      name: "Non-interactive destructive confirmation",
      ok: noninteractiveConfirmationSupported,
      detail: noninteractiveConfirmationSupported
        ? "--yes is available for non-interactive destructive commands"
        : "delete-func --help did not advertise --yes confirmation bypass",
    });
    checks.push({
      name: "Binding type generation",
      ok: typesSupported,
      detail: typesSupported ? "types can generate TypeScript binding declarations" : "types --help capability not detected",
    });
    checks.push({
      name: "KV namespace storage",
      ok: kvStorageSupported,
      detail: kvStorageSupported
        ? "storage kv namespace lifecycle commands are available"
        : "storage kv --help did not advertise create/list/get/delete",
    });
    checks.push({
      name: "KV key management",
      ok: kvKeyManagementSupported,
      detail: kvKeyManagementSupported
        ? "storage kv key list/get/put/delete are available"
        : "storage kv key --help did not advertise full key management",
    });
    checks.push({
      name: "Remote SQL databases",
      ok: sqlDatabasesSupported,
      detail: sqlDatabasesSupported
        ? "storage sqldb execute supports --remote, --command, and --file"
        : "storage sqldb execute --help did not advertise --remote, --command, and --file",
    });
    checks.push({
      name: "Bound SQL parameters",
      ok: sqlBoundParametersSupported,
      detail: sqlBoundParametersSupported
        ? "storage sqldb execute supports --param and --param-json"
        : "storage sqldb execute --help did not advertise both --param and --param-json",
    });
    checks.push({
      name: "SQL database export",
      ok: sqlDatabaseExportSupported,
      detail: sqlDatabaseExportSupported
        ? "storage sqldb export supports --remote, --output, --table, --no-data, and --no-schema"
        : "storage sqldb export --help did not advertise the complete export surface",
    });
    checks.push({
      name: "SQL standard-input import",
      ok: sqlStdinImportSupported,
      detail: sqlStdinImportSupported
        ? "storage sqldb execute accepts --file - from standard input"
        : "storage sqldb execute --help did not advertise --file - standard-input input",
    });
    checks.push({
      name: "Custom domains",
      ok: customDomainsSupported,
      detail: customDomainsSupported
        ? "domains add/verify/list/delete and cert upload are available with non-interactive deletion"
        : "custom-domain help surfaces did not advertise the complete lifecycle, certificate paths, and delete --yes",
    });
    checks.push({
      name: "CPU sandboxes",
      ok: cpuSandboxesSupported,
      detail: cpuSandboxesSupported
        ? "sandbox-cpu create supports image/template sources, region selection, and --no-wait"
        : "sandbox-cpu create --help did not advertise image/template sources, --region, and --no-wait",
    });
    checks.push({
      name: "CPU sandbox auto-resume",
      ok: cpuSandboxAutoResumeSupported,
      detail: cpuSandboxAutoResumeSupported
        ? "sandbox-cpu create, batch, and update all support --auto-resume"
        : "sandbox-cpu help did not advertise --auto-resume on create, batch, and update",
    });
    checks.push({
      name: "CPU template logs",
      ok: cpuTemplateLogsSupported,
      detail: cpuTemplateLogsSupported
        ? "sandbox-cpu template logs supports build/start sources, --follow, and --region"
        : "sandbox-cpu template logs --help did not advertise build/start sources, --follow, and --region",
    });
    checks.push({
      name: "CPU sandbox private Networks",
      ok: cpuSandboxPrivateNetworkSupported,
      detail: cpuSandboxPrivateNetworkSupported
        ? "sandbox-cpu create, batch, fork, and network set advertise private-Network attachment"
        : "sandbox-cpu help did not advertise private-Network attachment across create, batch, fork, and network set",
    });
    checks.push({
      name: "GPU sandboxes",
      ok: gpuSandboxesSupported,
      detail: gpuSandboxesSupported
        ? "sandbox-gpu create supports --image, --gpu, and --wait"
        : "sandbox-gpu create --help did not advertise --image, --gpu, and --wait",
    });
    checks.push({
      name: "GPU sandbox idempotency",
      ok: gpuSandboxIdempotencySupported,
      detail: gpuSandboxIdempotencySupported
        ? "sandbox-gpu create accepts --idempotency-key for retries across runs"
        : "sandbox-gpu create --help did not advertise --idempotency-key",
    });
    checks.push({
      name: "Tunnel listener",
      ok: tunnelRunSupported,
      detail: tunnelRunSupported ? "tunnel run advertises token-based relay access" : "tunnel run --help did not advertise token-based relay access",
    });
    checks.push({
      name: "Private Network tunnel routes",
      ok: privateNetworkTunnelRoutesSupported,
      detail: privateNetworkTunnelRoutesSupported ? "network route add accepts a CIDR and --tunnel" : "network route add --help did not advertise CIDR routing through --tunnel",
    });
    checks.push({
      name: "WireGuard private ingress",
      ok: wireGuardIngressSupported,
      detail: wireGuardIngressSupported ? "network interface and peer creation advertise region, wait, and wg-quick config support" : "WireGuard interface/peer help did not advertise the complete ingress workflow",
    });
    checks.push({
      name: "Tailscale private ingress",
      ok: tailscaleIngressSupported,
      detail: tailscaleIngressSupported ? "network router create advertises region, routes, auth-key file, and wait" : "network router create --help did not advertise the complete Tailscale ingress workflow",
    });
    checks.push({
      name: "Large SQL database restore",
      ok: sqlDatabaseImportSupported,
      detail: sqlDatabaseImportSupported ? "storage sqldb import advertises --file, --from-export, --yes, and batched restore" : "storage sqldb import --help did not advertise the complete large-restore workflow",
    });
    checks.push({
      name: "SQL database region selection",
      ok: sqlDatabaseRegionSupported,
      detail: sqlDatabaseRegionSupported
        ? "storage sqldb create supports --region"
        : "storage sqldb create --help did not advertise --region",
    });
    checks.push({
      name: "Network DNS forward zones",
      ok: networkDnsForwardZonesSupported,
      detail: networkDnsForwardZonesSupported
        ? "network dns create and forward-zone add/remove support forwarded zones and --wait"
        : "network dns help did not advertise create --forward-zone plus forward-zone add/remove --wait",
    });
    checks.push({
      name: "Non-interactive CLI update",
      ok: selfUpdateSupported,
      detail: selfUpdateSupported ? "update --yes is available for scripts and CI" : "update --help did not advertise --yes",
    });

    try {
      const status = getEdgeAuthStatus();
      authenticated = status.authenticated;
      authMode = status.mode;
      checks.push({
        name: "Positively authenticated",
        ok: authenticated,
        detail: authenticated
          ? `mode: ${authMode}`
          : authMode === "unknown"
            ? "auth status output was not recognized as an authenticated state"
            : `not authenticated (mode: ${authMode})`,
      });
    } catch (err: any) {
      authMode = "unknown";
      checks.push({
        name: "Positively authenticated",
        ok: false,
        detail: err?.stderr?.toString?.() || err?.message || "failed to read auth status",
      });
    }

    try {
      const status = getEdgeRootStatus();
      rootStatusPassed = status.passed;
      checks.push({
        name: "CLI config, credentials, and connectivity",
        ok: rootStatusPassed,
        detail: rootStatusPassed
          ? "telnyx-edge status: all checks passed"
          : "telnyx-edge status did not report that all checks passed",
      });
    } catch (err: any) {
      checks.push({
        name: "CLI config, credentials, and connectivity",
        ok: false,
        detail: err?.stderr?.toString?.() || err?.message || "telnyx-edge status failed",
      });
    }
  }

  const mandatoryHandoffCapabilities = newFuncFromDirSupported && secretsAddSupported && shipSupported;
  const ready = installed && authenticated && rootStatusPassed && mandatoryHandoffCapabilities;
  let nextSteps: string[];
  if (!installed) {
    nextSteps = [
      "Install telnyx-edge from https://github.com/team-telnyx/edge-compute/releases.",
      "Authenticate: telnyx-edge auth api-key set <your-api-key> (non-interactive) or telnyx-edge auth login.",
      "Run telnyx-agent edge-doctor again.",
    ];
  } else if (!authenticated) {
    nextSteps = apiKeyAuthSupported
      ? [
          "Authenticate non-interactively: telnyx-edge auth api-key set <your-api-key>",
          "Confirm the positive marker with: telnyx-edge auth status",
          "Validate credentials and connectivity with: telnyx-edge status",
        ]
      : [
          "Authenticate with: telnyx-edge auth login",
          "Confirm the positive marker with: telnyx-edge auth status",
          "Validate credentials and connectivity with: telnyx-edge status",
        ];
  } else if (!rootStatusPassed) {
    nextSteps = [
      "Run telnyx-edge status and resolve every failed config, credential, or connectivity check.",
      "If credentials are invalid, authenticate again and rerun telnyx-edge status.",
      "Run telnyx-agent edge-doctor again; readiness requires the final 'All checks passed' marker.",
    ];
  } else if (!mandatoryHandoffCapabilities) {
    const missing = [
      !newFuncFromDirSupported && "new-func --from-dir",
      !secretsAddSupported && "secrets add <key> <value>",
      !shipSupported && "ship",
    ].filter((value): value is string => Boolean(value));
    nextSteps = [
      `Upgrade telnyx-edge: the executable setup handoffs require ${missing.join(", ")}.`,
      "Verify each missing command or flag on its own --help surface, then rerun telnyx-agent edge-doctor.",
    ];
  } else {
    nextSteps = [
      "Create an executable MCP handoff: telnyx-agent setup-edge-mcp --name my-mcp-server",
      "Or create a signed webhook handoff: telnyx-agent setup-edge-webhook --name my-webhook",
    ];
    if (inspectSupported) {
      nextSteps.push("After shipping, verify deploy details with: telnyx-edge inspect <function-name>");
    }
    if (actorInstancesSupported) {
      nextSteps.push("For actors, inspect persisted instance metadata with: telnyx-edge actors instances <type>");
    } else if (statefulActorsSupported) {
      nextSteps.push("Actor scaffolding is available, but this CLI does not expose actors instances; upgrade telnyx-edge for that view.");
    }
    if (actorMetricsSupported) {
      nextSteps.push("Summarize actor traffic and resources with: telnyx-edge actors metrics <type> --since 24h");
    }
    if (shipStatusSupported) {
      nextSteps.push("Diagnose the latest ship before resetting it: telnyx-edge ship status <function-name> --logs");
    }
    if (runtimeLogsSupported) {
      nextSteps.push("Read deployed-function runtime logs with: telnyx-edge logs <function-name> --since 10m --last 200");
    }
    if (invocationLogsSupported) {
      nextSteps.push("Read HTTP invocation records with: telnyx-edge logs <function-name> --type invocations --since 10m --last 200");
    }
    if (liveLogTailSupported) {
      nextSteps.push("Tail live function logs with: telnyx-edge logs <function-name> --tail");
    }
    if (logExportSupported) {
      nextSteps.push("Export runtime and invocation logs over OTLP with: telnyx-edge log-export set <function-name> --endpoint https://<otlp-endpoint>");
    }
    if (functionMetricsSupported) {
      nextSteps.push("Summarize function traffic and resources with: telnyx-edge metrics <function-name> --since 24h");
    }
    if (deploymentsSupported) {
      nextSteps.push("Review per-ship outcomes with: telnyx-edge deployments <function-name>");
    }
    if (resetFuncSupported) {
      nextSteps.push(`Recover a failed deployment with: telnyx-edge reset-func <function-name>${resetFuncNoninteractiveConfirmationSupported ? " --yes" : ""}`);
    }
    if (typesSupported) {
      nextSteps.push("Generate TypeScript binding declarations with: telnyx-edge types");
    }
    if (kvStorageSupported && kvKeyManagementSupported) {
      nextSteps.push("Manage KV namespaces and values with: telnyx-edge storage kv --help");
    }
    if (sqlDatabasesSupported) {
      nextSteps.push("Run remote SQL with: telnyx-edge storage sqldb execute <database> --remote --command \"SELECT 1\"");
    }
    if (sqlBoundParametersSupported) {
      nextSteps.push("Bind SQL inputs safely with repeatable --param (strings) and --param-json (numbers, booleans, or null).");
    }
    if (sqlDatabaseExportSupported) {
      nextSteps.push("Export a remote SQL database with: telnyx-edge storage sqldb export <database> --remote --output ./database.sql");
    }
    if (sqlDatabaseExportSupported && sqlStdinImportSupported) {
      nextSteps.push("Copy SQL data only to an empty/disposable destination (imports can partially modify it on failure): telnyx-edge storage sqldb export <source-database> --remote --output - | telnyx-edge storage sqldb execute <destination-database> --remote --file -");
    }
    if (customDomainsSupported) {
      nextSteps.push("Route a hostname with: telnyx-edge domains add <hostname> <function-id>, then follow the DNS verification and TLS certificate workflow.");
    }
    if (cpuSandboxesSupported) {
      nextSteps.push("Run a CPU sandbox with: telnyx-edge sandbox-cpu create --image docker.io/library/python:3.13-slim --name job -- sleep infinity");
    }
    if (cpuSandboxAutoResumeSupported) {
      nextSteps.push("Wake paused CPU sandboxes on port traffic with: telnyx-edge sandbox-cpu create --image <ref> --auto-resume");
    }
    if (cpuTemplateLogsSupported) {
      nextSteps.push("Read CPU template build output with: telnyx-edge sandbox-cpu template logs <id-or-name> --source build");
    }
    if (cpuSandboxPrivateNetworkSupported) {
      nextSteps.push("Attach a CPU sandbox to a private Network with: telnyx-edge sandbox-cpu create --image <ref> --private-network <network-uuid>");
    }
    if (gpuSandboxesSupported) {
      nextSteps.push("Run a GPU sandbox with: telnyx-edge sandbox-gpu create --image <ref> --gpu <TYPE[:COUNT]> --wait");
    }
    if (gpuSandboxIdempotencySupported) {
      nextSteps.push("Make GPU sandbox retries safe across runs with: telnyx-edge sandbox-gpu create --image <ref> --gpu <TYPE[:COUNT]> --idempotency-key <key>");
    }
    if (tunnelRunSupported) {
      nextSteps.push("Run a local tunnel listener with: telnyx-edge tunnel run --token <tnl_token>");
    }
    if (privateNetworkTunnelRoutesSupported) {
      nextSteps.push("Route a private CIDR to that listener with: telnyx-edge network route add <network> <cidr> --tunnel <tunnel>");
    }
    if (wireGuardIngressSupported) {
      nextSteps.push("Create WireGuard ingress with: telnyx-edge network interface create <network> --region <region> --wait, then network peer create <interface> <name>");
    }
    if (tailscaleIngressSupported) {
      nextSteps.push("Create Tailscale ingress with: telnyx-edge network router create <network> --region <region> --route <cidr> --auth-key-file <file> --wait");
    }
    if (sqlDatabaseImportSupported) {
      nextSteps.push("Restore a large SQL dump with: telnyx-edge storage sqldb import <database> --file ./database.sql --yes");
    }
    if (sqlDatabaseRegionSupported) {
      nextSteps.push("Choose a SQL database region at creation (it cannot be changed later): telnyx-edge storage sqldb create --name <name> --region <region>");
    }
    if (networkDnsForwardZonesSupported) {
      nextSteps.push("Forward private DNS zones with: telnyx-edge network dns create <network> --region <region> --forward-zone <zone>=<private-ip> --wait");
    }
    if (selfUpdateSupported) {
      nextSteps.push("Update non-interactively with: telnyx-edge update --yes");
    }
    const missingOptional = [
      !shipStatusSupported && "ship status <function> --logs diagnostics",
      !runtimeLogsSupported && "runtime logs",
      !invocationLogsSupported && "invocation logs",
      !liveLogTailSupported && "live log tail",
      !logExportSupported && "OTLP log export",
      !functionMetricsSupported && "function metrics",
      !deploymentsSupported && "deployment history",
      !resetFuncSupported && "reset-func",
      resetFuncSupported && !resetFuncNoninteractiveConfirmationSupported && "reset-func --yes",
      !noninteractiveConfirmationSupported && "destructive-command --yes",
      !typesSupported && "types",
      !kvStorageSupported && "KV namespaces",
      !kvKeyManagementSupported && "KV keys",
      !sqlDatabasesSupported && "remote SQL execution",
      !sqlBoundParametersSupported && "SQL --param/--param-json bindings",
      !sqlDatabaseExportSupported && "SQL database export",
      !sqlStdinImportSupported && "SQL standard-input import",
      !customDomainsSupported && "custom domains",
      !actorMetricsSupported && "actor metrics",
      !cpuSandboxesSupported && "CPU sandboxes",
      !cpuSandboxAutoResumeSupported && "CPU sandbox auto-resume",
      !cpuTemplateLogsSupported && "CPU template logs",
      !cpuSandboxPrivateNetworkSupported && "CPU sandbox private Networks",
      !gpuSandboxesSupported && "GPU sandboxes",
      !gpuSandboxIdempotencySupported && "GPU sandbox idempotency",
      !tunnelRunSupported && "tunnel listener",
      !privateNetworkTunnelRoutesSupported && "Private Network tunnel routes",
      !wireGuardIngressSupported && "WireGuard private ingress",
      !tailscaleIngressSupported && "Tailscale private ingress",
      !sqlDatabaseImportSupported && "large SQL database restore",
      !sqlDatabaseRegionSupported && "SQL database region selection",
      !networkDnsForwardZonesSupported && "Network DNS forward zones",
      !selfUpdateSupported && "update --yes",
    ].filter((value): value is string => Boolean(value));
    if (missingOptional.length > 0) {
      nextSteps.push(`Optional capabilities not detected; upgrade telnyx-edge if needed: ${missingOptional.join(", ")}.`);
    }
  }

  const result: EdgeDoctorResult = {
    ready,
    telnyx_edge_installed: installed,
    telnyx_edge_version: version,
    authenticated,
    auth_mode: authMode,
    root_status_passed: rootStatusPassed,
    api_key_auth_supported: apiKeyAuthSupported,
    new_func_from_dir_supported: newFuncFromDirSupported,
    secrets_add_supported: secretsAddSupported,
    ship_supported: shipSupported,
    ship_status_supported: shipStatusSupported,
    runtime_logs_supported: runtimeLogsSupported,
    invocation_logs_supported: invocationLogsSupported,
    live_log_tail_supported: liveLogTailSupported,
    log_export_supported: logExportSupported,
    function_metrics_supported: functionMetricsSupported,
    deployments_supported: deploymentsSupported,
    stateful_actors_supported: statefulActorsSupported,
    inspect_supported: inspectSupported,
    actor_instances_supported: actorInstancesSupported,
    actor_metrics_supported: actorMetricsSupported,
    reset_func_supported: resetFuncSupported,
    reset_func_noninteractive_confirmation_supported: resetFuncNoninteractiveConfirmationSupported,
    noninteractive_confirmation_supported: noninteractiveConfirmationSupported,
    types_supported: typesSupported,
    kv_storage_supported: kvStorageSupported,
    kv_key_management_supported: kvKeyManagementSupported,
    sql_databases_supported: sqlDatabasesSupported,
    sql_bound_parameters_supported: sqlBoundParametersSupported,
    sql_database_export_supported: sqlDatabaseExportSupported,
    sql_stdin_import_supported: sqlStdinImportSupported,
    custom_domains_supported: customDomainsSupported,
    cpu_sandboxes_supported: cpuSandboxesSupported,
    cpu_sandbox_auto_resume_supported: cpuSandboxAutoResumeSupported,
    cpu_template_logs_supported: cpuTemplateLogsSupported,
    cpu_sandbox_private_network_supported: cpuSandboxPrivateNetworkSupported,
    gpu_sandboxes_supported: gpuSandboxesSupported,
    gpu_sandbox_idempotency_supported: gpuSandboxIdempotencySupported,
    tunnel_run_supported: tunnelRunSupported,
    private_network_tunnel_routes_supported: privateNetworkTunnelRoutesSupported,
    wireguard_ingress_supported: wireGuardIngressSupported,
    tailscale_ingress_supported: tailscaleIngressSupported,
    sql_database_import_supported: sqlDatabaseImportSupported,
    sql_database_region_supported: sqlDatabaseRegionSupported,
    network_dns_forward_zones_supported: networkDnsForwardZonesSupported,
    self_update_supported: selfUpdateSupported,
    checks,
    next_steps: nextSteps,
  };

  if (jsonOutput) {
    outputJson(result);
    return;
  }

  if (ready) {
    printSuccess("Edge Compute handoff is ready", {
      "telnyx-edge": version ?? "installed",
      Auth: authMode,
      "Root status": "all checks passed",
      Ready: "✓",
    });
  } else {
    printError("Edge Compute handoff is not ready yet.");
    if (!installed) {
      printWarning("Install telnyx-edge first — team-telnyx/ai does not own Edge lifecycle directly.");
    } else if (!authenticated) {
      printWarning(apiKeyAuthSupported
        ? "telnyx-edge is installed but not positively authenticated. Prefer API-key auth for agents."
        : "telnyx-edge is installed but not positively authenticated.");
    } else if (!rootStatusPassed) {
      printWarning("Authentication is present, but telnyx-edge status did not pass every config/connectivity/credential check.");
    } else {
      printWarning("telnyx-edge is healthy, but it lacks one or more commands required by the executable setup handoffs.");
    }
  }

  console.log("  Checks:");
  for (const check of checks) {
    console.log(`    ${check.ok ? "✓" : "✗"} ${check.name}: ${check.detail}`);
  }
  console.log("\n  Next steps:");
  for (const step of nextSteps) {
    console.log(`    - ${step}`);
  }
  console.log();
}
