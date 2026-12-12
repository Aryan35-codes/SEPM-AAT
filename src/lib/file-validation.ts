import {
  ALLOWED_FILE_TYPES,
  FILE_TYPE_SPECS,
  type AllowedFileType,
} from "./constants";

export function extractFileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0 || dot === fileName.length - 1) return "";
  return fileName.slice(dot + 1).trim().toLowerCase();
}

export function normalizeAllowedFileType(ext: string): AllowedFileType | null {
  const lower = ext.trim().toLowerCase();
  for (const type of ALLOWED_FILE_TYPES) {
    if (FILE_TYPE_SPECS[type].extensions.includes(lower)) {
      return type;
    }
  }
  return null;
}

/**
 * Validates file signature bytes manually against the allowed type specification.
 * - PDF: %PDF
 * - DOCX / PPTX / XLSX / ZIP: PK\x03\x04
 * - PNG: 89 50 4E 47
 * - JPG: FF D8 FF
 * - TXT: no signature; rejects null bytes (0x00)
 */
export function validateFileSignature(
  type: AllowedFileType,
  bytes: Uint8Array
): boolean {
  const spec = FILE_TYPE_SPECS[type];
  if (spec.signature === null) {
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] === 0x00) {
        return false;
      }
    }
    return true;
  }

  if (bytes.length < spec.signature.length) {
    return false;
  }

  for (let i = 0; i < spec.signature.length; i++) {
    if (bytes[i] !== spec.signature[i]) {
      return false;
    }
  }
  return true;
}

export function formatAllowedTypesRequirement(params: {
  allowedTypes: string[];
  maxFiles: number;
  maxFileSizeMb: number;
}): string {
  const labels = params.allowedTypes.map((t) => t.toUpperCase());
  const typesText =
    labels.length === 1
      ? labels[0]
      : labels.length === 2
        ? `${labels[0]} or ${labels[1]}`
        : `${labels.slice(0, -1).join(", ")}, or ${labels[labels.length - 1]}`;
  const filesText =
    params.maxFiles === 1 ? "1 file" : `up to ${params.maxFiles} files`;
  return `${typesText}, ${filesText}, ${params.maxFileSizeMb} MB each`;
}

