import { join } from "node:path";

export const TELNYX_CLI_VERSION = "0.32.0";

/**
 * SHA-256 of the release's `telnyx_<version>_checksums.txt` asset. Postinstall checks the downloaded
 * checksums file against this pinned digest, then checks the archive against the line for its name in that
 * file, so a tampered release asset cannot pass by publishing a matching checksums file next to it.
 * Update it together with TELNYX_CLI_VERSION:
 *   gh release download v<version> -R team-telnyx/telnyx-cli -p 'telnyx_<version>_checksums.txt' -O - | shasum -a 256
 */
export const TELNYX_CLI_CHECKSUMS_SHA256 = "4169a2969d3008003320c48b6861f576e8389072b4b961e65225769443b19973";

export const TELNYX_CLI_RELEASE_BASE_URL = "https://github.com/team-telnyx/telnyx-cli/releases/download";

export interface TelnyxCliRelease {
  archiveName: string;
  executableName: "telnyx" | "telnyx.exe";
}

const RELEASES: Readonly<Record<string, TelnyxCliRelease>> = {
  "darwin-x64": { archiveName: `telnyx_${TELNYX_CLI_VERSION}_macos_amd64.zip`, executableName: "telnyx" },
  "darwin-arm64": { archiveName: `telnyx_${TELNYX_CLI_VERSION}_macos_arm64.zip`, executableName: "telnyx" },
  "linux-x64": { archiveName: `telnyx_${TELNYX_CLI_VERSION}_linux_amd64.tar.gz`, executableName: "telnyx" },
  "linux-arm64": { archiveName: `telnyx_${TELNYX_CLI_VERSION}_linux_arm64.tar.gz`, executableName: "telnyx" },
  "win32-x64": { archiveName: `telnyx_${TELNYX_CLI_VERSION}_windows_amd64.zip`, executableName: "telnyx.exe" },
  "win32-arm64": { archiveName: `telnyx_${TELNYX_CLI_VERSION}_windows_arm64.zip`, executableName: "telnyx.exe" },
};

export function getTelnyxCliRelease(platform: NodeJS.Platform, arch: string): TelnyxCliRelease | null {
  return RELEASES[`${platform}-${arch}`] ?? null;
}

export function telnyxCliReleaseUrl(release: TelnyxCliRelease): string {
  return `${TELNYX_CLI_RELEASE_BASE_URL}/v${TELNYX_CLI_VERSION}/${release.archiveName}`;
}

export function telnyxCliChecksumsName(): string {
  return `telnyx_${TELNYX_CLI_VERSION}_checksums.txt`;
}

export function telnyxCliChecksumsUrl(): string {
  return `${TELNYX_CLI_RELEASE_BASE_URL}/v${TELNYX_CLI_VERSION}/${telnyxCliChecksumsName()}`;
}

export function vendoredTelnyxCliPath(vendorDir: string, platform: NodeJS.Platform): string {
  return join(vendorDir, platform === "win32" ? "telnyx.exe" : "telnyx");
}
