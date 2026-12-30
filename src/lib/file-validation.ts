import { createHash } from "node:crypto";
import { ValidationError } from "@/modules/authorization/authorization.errors";

export type SupportedUploadMime =
  | "application/pdf"
  | "image/png"
  | "image/jpeg"
  | "image/webp";

export interface ValidatedFileResult {
  mimeType: SupportedUploadMime;
  extension: "pdf" | "png" | "jpg" | "webp";
  fileSize: number;
  sha256Hash: string;
  widthPx: number | null;
  heightPx: number | null;
}

const MAX_IMAGE_PIXELS = 25_000_000;
const MAX_IMAGE_DIMENSION = 10_000;

export function sanitizeFilename(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "upload";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  return cleaned || "upload";
}

function detectMimeFromSignature(
  buf: Buffer
): { mime: SupportedUploadMime; ext: "pdf" | "png" | "jpg" | "webp" } | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { mime: "application/pdf", ext: "pdf" };
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  if (
    buf.length >= 3 &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff
  ) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

function parsePngDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 24 || buf.subarray(12, 16).toString("ascii") !== "IHDR") {
    return null;
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

function parseJpegDimensions(buf: Buffer): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = buf[offset + 1]!;
    if (marker === 0xd9 || marker === 0xda) break;
    const len = buf.readUInt16BE(offset + 2);
    if (len < 2) break;
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      if (offset + 9 <= buf.length) {
        return {
          height: buf.readUInt16BE(offset + 5),
          width: buf.readUInt16BE(offset + 7),
        };
      }
      break;
    }
    offset += 2 + len;
  }
  return null;
}

function parseWebpDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 30) return null;
  const chunk = buf.subarray(12, 16).toString("ascii");
  if (chunk === "VP8X" && buf.length >= 30) {
    const width = 1 + (buf[24]! | (buf[25]! << 8) | (buf[26]! << 16));
    const height = 1 + (buf[27]! | (buf[28]! << 8) | (buf[29]! << 16));
    return { width, height };
  }
  if (chunk === "VP8 " && buf.length >= 30) {
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  if (chunk === "VP8L" && buf.length >= 25) {
    const bits = buf.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  return null;
}

/**
 * Validates file buffer using magic-byte signatures, size bounds, and image
 * dimension limits (preventing decompression bombs and SVG/executable uploads).
 */
export function validateUploadedFile(
  buffer: Buffer,
  options: {
    allowedMimes: readonly SupportedUploadMime[];
    maxBytes: number;
    declaredMimeType?: string;
  }
): ValidatedFileResult {
  if (!buffer || buffer.length === 0) {
    throw new ValidationError("Uploaded file must not be empty");
  }
  if (buffer.length > options.maxBytes) {
    throw new ValidationError(
      `Uploaded file exceeds maximum allowed size of ${options.maxBytes} bytes`
    );
  }

  const detected = detectMimeFromSignature(buffer);
  if (!detected) {
    throw new ValidationError(
      "Unsupported or invalid file signature; only PDF, PNG, JPEG, and WebP are permitted"
    );
  }
  if (!options.allowedMimes.includes(detected.mime)) {
    throw new ValidationError(
      `File type "${detected.mime}" is not permitted for this operation`
    );
  }
  if (
    options.declaredMimeType &&
    options.declaredMimeType.toLowerCase() !== detected.mime &&
    !(
      options.declaredMimeType.toLowerCase() === "image/jpg" &&
      detected.mime === "image/jpeg"
    )
  ) {
    throw new ValidationError(
      "Declared MIME type does not match actual file signature"
    );
  }

  let widthPx: number | null = null;
  let heightPx: number | null = null;

  if (detected.mime.startsWith("image/")) {
    const dims =
      detected.mime === "image/png"
        ? parsePngDimensions(buffer)
        : detected.mime === "image/jpeg"
          ? parseJpegDimensions(buffer)
          : parseWebpDimensions(buffer);

    if (!dims || dims.width <= 0 || dims.height <= 0) {
      throw new ValidationError("Could not verify valid image dimensions");
    }
    if (
      dims.width > MAX_IMAGE_DIMENSION ||
      dims.height > MAX_IMAGE_DIMENSION ||
      dims.width * dims.height > MAX_IMAGE_PIXELS
    ) {
      throw new ValidationError(
        "Image dimensions exceed maximum safe pixel limits"
      );
    }
    widthPx = dims.width;
    heightPx = dims.height;
  }

  const sha256Hash = createHash("sha256").update(buffer).digest("hex");

  return {
    mimeType: detected.mime,
    extension: detected.ext,
    fileSize: buffer.length,
    sha256Hash,
    widthPx,
    heightPx,
  };
}

