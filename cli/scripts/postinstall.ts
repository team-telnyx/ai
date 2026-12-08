/**
 * Postinstall script — downloads the telnyx CLI (Go binary) for the current platform.
 * Same pattern as esbuild, prisma, turbo.
 *
 * Compiled to dist/postinstall.js by scripts/build.mjs; scripts/postinstall.mjs is the package `postinstall` entry.
 */
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compareSemanticVersions, parseTelnyxGoCliVersion } from "../src/semantic-version.ts";
import {
  getTelnyxCliRelease,
  TELNYX_CLI_CHECKSUMS_SHA256,
  TELNYX_CLI_VERSION,
  telnyxCliChecksumsUrl,
  telnyxCliReleaseUrl,
  vendoredTelnyxCliPath,
} from "../src/platform-release.ts";
import { extractFileFromArchive, IntegrityError, verifyReleaseArchive } from "../src/release-archive.ts";

const VERSION = TELNYX_CLI_VERSION; // Includes messages whatsapp and the advanced messaging sender actions

const SKIP_ENV = "TELNYX_AGENT_CLI_SKIP_DOWNLOAD";
const VENDOR_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "vendor");
const DOWNLOAD_TIMEOUT_MS = 120_000;

/**
 * Download `url` to `dest`. Uses curl (no shell; ships with macOS, Linux and Windows 10+) because it honours
 * HTTPS_PROXY and friends, and falls back to Node's fetch when curl is not installed.
 */
async function download(url: string, dest: string): Promise<Buffer> {
  try {
    execFileSync("curl", ["-fsSL", "--retry", "2", "-o", dest, url], {
      stdio: ["ignore", "ignore", "inherit"],
      timeout: DOWNLOAD_TIMEOUT_MS,
    });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    if (["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"].some((name) => process.env[name])) {
      console.warn("⚠ curl not found; falling back to Node fetch, which does not use the HTTPS_PROXY/HTTP_PROXY settings.");
    }
    const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`GET ${url} returned HTTP ${response.status}`);
    writeFileSync(dest, new Uint8Array(await response.arrayBuffer()));
  }
  return readFileSync(dest);
}

async function main() {
  const skip = process.env[SKIP_ENV];
  if (skip && skip !== "0" && skip.toLowerCase() !== "false") {
    console.log(`${SKIP_ENV} is set; skipping the telnyx CLI download. Put telnyx on PATH or set TELNYX_CLI_PATH.`);
    return;
  }

  const binDir = VENDOR_DIR;
  const binaryPath = vendoredTelnyxCliPath(binDir, process.platform);
  const vendorExists = existsSync(binaryPath);

  // Runtime prefers the platform-specific vendored executable, so validate it before considering PATH. A
  // stale vendor must be refreshed even when PATH contains a compatible CLI.
  const candidate = vendorExists ? binaryPath : "telnyx";
  try {
    const out = execFileSync(candidate, ["--version"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const installedVersion = parseTelnyxGoCliVersion(out);
    if (installedVersion) {
      const comparison = compareSemanticVersions(installedVersion, VERSION);
      if (comparison !== null && comparison >= 0) {
        const location = vendorExists ? "vendored" : "on PATH";
        console.log(`✓ telnyx CLI ${installedVersion} already installed ${location} (>= ${VERSION})`);
        return;
      }
      const location = vendorExists ? "Vendored telnyx CLI" : "telnyx CLI on PATH";
      console.log(`⚠ ${location} ${installedVersion} found but ${VERSION} required — downloading…`);
    } else {
      const location = vendorExists ? "Vendored telnyx CLI" : "telnyx CLI on PATH";
      console.log(`⚠ ${location} has an unrecognized version — downloading v${VERSION}…`);
    }
  } catch {
    if (vendorExists) {
      console.log(`⚠ Vendored telnyx CLI could not be validated — downloading v${VERSION}…`);
    }
  }

  const key = `${process.platform}-${process.arch}`;
  const release = getTelnyxCliRelease(process.platform, process.arch);
  if (!release) {
    console.warn(
      `⚠ No prebuilt telnyx CLI for ${key}. Install manually: go install github.com/team-telnyx/telnyx-cli/cmd/telnyx@latest`,
    );
    return;
  }

  mkdirSync(binDir, { recursive: true });
  const url = telnyxCliReleaseUrl(release);
  const archivePath = join(binDir, release.archiveName);
  const checksumsPath = join(binDir, `${release.archiveName}.checksums.txt`);
  const tmpBinaryPath = `${binaryPath}.download-${process.pid}`;

  console.log(`Downloading telnyx CLI v${VERSION} for ${key}...`);
  try {
    const checksumsText = await download(telnyxCliChecksumsUrl(), checksumsPath);
    const archive = await download(url, archivePath);
    verifyReleaseArchive({
      checksumsText,
      checksumsSha256: TELNYX_CLI_CHECKSUMS_SHA256,
      archive,
      archiveName: release.archiveName,
    });
    const executable = extractFileFromArchive(release.archiveName, archive, release.executableName);

    // Write to a temporary sibling, then rename over the old binary so an interrupted install never leaves a
    // half-written executable at the path the runtime prefers.
    writeFileSync(tmpBinaryPath, executable, { mode: 0o755 });
    chmodSync(tmpBinaryPath, 0o755);
    renameSync(tmpBinaryPath, binaryPath);
  } finally {
    // The archive and checksums file are always removed, including after a checksum mismatch.
    for (const path of [archivePath, checksumsPath, tmpBinaryPath]) rmSync(path, { force: true });
  }
  console.log(`✓ telnyx CLI v${VERSION} verified (SHA-256) and installed to ${binaryPath}`);
}

main().catch((err) => {
  if (err instanceof IntegrityError) {
    const kept = existsSync(vendoredTelnyxCliPath(VENDOR_DIR, process.platform));
    // A checksum failure means the bytes we received are not the published release. Fail the install loudly
    // instead of falling back, and never write the unverified binary.
    console.error(`✖ telnyx CLI v${VERSION} failed integrity verification: ${err.message}`);
    console.error(
      kept
        ? "  The downloaded files were deleted. The existing vendored telnyx CLI was kept unchanged."
        : "  The downloaded files were deleted and nothing was installed.",
    );
    console.error(
      `  Retry the install. If it keeps failing, report it at https://github.com/team-telnyx/ai/issues, or set ${SKIP_ENV}=1 and install the telnyx CLI yourself.`,
    );
    process.exitCode = 1;
    return;
  }
  console.warn(`⚠ Failed to install telnyx CLI: ${err.message}`);
  console.warn(
    "Install manually: go install github.com/team-telnyx/telnyx-cli/cmd/telnyx@latest",
  );
  // Don't fail the install — the CLI will give a helpful error at runtime
});
