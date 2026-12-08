/**
 * Integrity checks and archive extraction for the Telnyx CLI release download.
 *
 * Pure Node (crypto + zlib), so postinstall does not depend on curl, tar, unzip or rm being on PATH. That keeps
 * it working on Windows, where those tools are often missing or behave differently.
 */
import { createHash } from "node:crypto";
import { gunzipSync, inflateRawSync } from "node:zlib";

/** Upper bound for any decompressed archive or entry (the real CLI binary is ~55 MB). */
export const MAX_DECOMPRESSED_BYTES = 256 * 1024 * 1024;

export class IntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IntegrityError";
  }
}

export function sha256Hex(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * Parse a goreleaser `checksums.txt` (`<sha256>  <file name>` per line) into a name → digest map.
 * Lines that do not look like a SHA-256 entry are ignored.
 */
export function parseChecksums(text: string): Map<string, string> {
  const entries = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const match = /^([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/.exec(line);
    if (match) entries.set(match[2], match[1].toLowerCase());
  }
  return entries;
}

/** Throw IntegrityError unless `data` hashes to `expected`. */
export function assertSha256(data: Uint8Array, expected: string, label: string): void {
  const actual = sha256Hex(data);
  if (actual !== expected.toLowerCase()) {
    throw new IntegrityError(`${label}: SHA-256 mismatch (expected ${expected.toLowerCase()}, got ${actual})`);
  }
}

/**
 * Verify `archive` against the checksums file: the checksums file must match its pinned digest, and must list
 * `archiveName` with the archive's digest.
 */
export function verifyReleaseArchive(options: {
  checksumsText: Uint8Array;
  checksumsSha256: string;
  archive: Uint8Array;
  archiveName: string;
}): void {
  assertSha256(options.checksumsText, options.checksumsSha256, "checksums file");
  const expected = parseChecksums(Buffer.from(options.checksumsText).toString("utf8")).get(options.archiveName);
  if (!expected) {
    throw new IntegrityError(`checksums file has no entry for ${options.archiveName}`);
  }
  assertSha256(options.archive, expected, options.archiveName);
}

function normalizeEntryName(name: string): string {
  return name.replace(/\\/g, "/").replace(/^\.\//, "");
}

function readCString(buf: Buffer, start: number, length: number): string {
  const slice = buf.subarray(start, start + length);
  const nul = slice.indexOf(0);
  return slice.subarray(0, nul === -1 ? slice.length : nul).toString("utf8");
}

function parsePaxPath(data: Buffer): string | undefined {
  // PAX records: "<len> <key>=<value>\n"
  let offset = 0;
  while (offset < data.length) {
    const space = data.indexOf(0x20, offset);
    if (space === -1) break;
    const len = Number.parseInt(data.subarray(offset, space).toString("ascii"), 10);
    if (!Number.isFinite(len) || len <= 0) break;
    const record = data.subarray(space + 1, offset + len - 1).toString("utf8");
    const eq = record.indexOf("=");
    if (eq !== -1 && record.slice(0, eq) === "path") return record.slice(eq + 1);
    offset += len;
  }
  return undefined;
}

/** Return the contents of the regular file `entryName` from a gzip-compressed tar archive. */
export function extractFileFromTarGz(archive: Uint8Array, entryName: string): Buffer {
  const tar = gunzipSync(archive, { maxOutputLength: MAX_DECOMPRESSED_BYTES });
  const wanted = normalizeEntryName(entryName);
  let offset = 0;
  let pendingName: string | undefined;

  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;

    const sizeField = readCString(header, 124, 12).trim();
    const size = Number.parseInt(sizeField || "0", 8);
    if (!Number.isFinite(size) || size < 0) throw new Error(`Invalid tar entry size at offset ${offset}`);
    const typeflag = String.fromCharCode(header[156] || 0x30);
    const magic = readCString(header, 257, 6);
    const prefix = magic.startsWith("ustar") ? readCString(header, 345, 155) : "";
    const rawName = readCString(header, 0, 100);
    const dataStart = offset + 512;
    const data = tar.subarray(dataStart, dataStart + size);
    offset = dataStart + Math.ceil(size / 512) * 512;

    if (typeflag === "x") {
      pendingName = parsePaxPath(data) ?? pendingName;
      continue;
    }
    if (typeflag === "L") {
      pendingName = readCString(data, 0, data.length);
      continue;
    }

    const name = normalizeEntryName(pendingName ?? (prefix ? `${prefix}/${rawName}` : rawName));
    pendingName = undefined;
    if ((typeflag === "0" || typeflag === "\0") && name === wanted) {
      if (data.length !== size) throw new Error(`Truncated tar entry ${name}`);
      return Buffer.from(data);
    }
  }
  throw new Error(`${entryName} not found in archive`);
}

/** Return the contents of `entryName` from a zip archive (stored or deflated entries). */
export function extractFileFromZip(archive: Uint8Array, entryName: string): Buffer {
  const zip = Buffer.from(archive.buffer, archive.byteOffset, archive.byteLength);
  const wanted = normalizeEntryName(entryName);

  // End of central directory record: 22 bytes plus an optional comment of up to 65535 bytes.
  const minEocd = Math.max(0, zip.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = zip.length - 22; i >= minEocd; i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error("Not a zip archive (no end of central directory)");

  const entryCount = zip.readUInt16LE(eocd + 10);
  let cursor = zip.readUInt32LE(eocd + 16);
  if (cursor === 0xffffffff || entryCount === 0xffff) throw new Error("ZIP64 archives are not supported");

  for (let i = 0; i < entryCount; i++) {
    if (zip.readUInt32LE(cursor) !== 0x02014b50) throw new Error("Corrupt zip central directory");
    const method = zip.readUInt16LE(cursor + 10);
    const compressedSize = zip.readUInt32LE(cursor + 20);
    const uncompressedSize = zip.readUInt32LE(cursor + 24);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    const localHeaderOffset = zip.readUInt32LE(cursor + 42);
    const name = normalizeEntryName(zip.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8"));
    cursor += 46 + nameLength + extraLength + commentLength;

    if (name !== wanted) continue;
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      throw new Error("ZIP64 entries are not supported");
    }
    if (zip.readUInt32LE(localHeaderOffset) !== 0x04034b50) throw new Error(`Corrupt local header for ${name}`);
    const dataStart = localHeaderOffset + 30
      + zip.readUInt16LE(localHeaderOffset + 26)
      + zip.readUInt16LE(localHeaderOffset + 28);
    const compressed = zip.subarray(dataStart, dataStart + compressedSize);

    let contents: Buffer;
    if (method === 0) contents = Buffer.from(compressed);
    else if (method === 8) contents = inflateRawSync(compressed, { maxOutputLength: MAX_DECOMPRESSED_BYTES });
    else throw new Error(`Unsupported zip compression method ${method} for ${name}`);

    if (contents.length !== uncompressedSize) throw new Error(`Size mismatch extracting ${name}`);
    return contents;
  }
  throw new Error(`${entryName} not found in archive`);
}

export function extractFileFromArchive(archiveName: string, archive: Uint8Array, entryName: string): Buffer {
  if (archiveName.endsWith(".tar.gz")) return extractFileFromTarGz(archive, entryName);
  if (archiveName.endsWith(".zip")) return extractFileFromZip(archive, entryName);
  throw new Error(`Unsupported archive format: ${archiveName}`);
}
