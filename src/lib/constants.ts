export const PRODUCT_NAME =
  process.env.NEXT_PUBLIC_PRODUCT_NAME?.trim() || "Classbook";

export const INSTITUTION_NAME =
  process.env.NEXT_PUBLIC_INSTITUTION_NAME?.trim() ||
  "MVJ College of Engineering";

export const SUPPORT_EMAIL =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || "support@mvjce.edu.in";

export const APP_TIMEZONE = process.env.APP_TIMEZONE?.trim() || "Asia/Kolkata";

export const DEFAULT_PAGE_SIZE = 25;

export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_LOCKOUT_MINUTES = 15;

export const RESET_TOKEN_TTL_MINUTES = 30;
export const INVITE_TOKEN_TTL_DAYS = 7;
export const MANUAL_REMINDER_COOLDOWN_HOURS = 6;

export const ATTACHMENT_MAX_FILES = 5;
export const ATTACHMENT_MAX_FILE_SIZE_MB = 25;

export const RECEIPT_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export const ALLOWED_FILE_TYPES = [
  "pdf",
  "docx",
  "pptx",
  "xlsx",
  "zip",
  "jpg",
  "png",
  "txt",
] as const;

export type AllowedFileType = (typeof ALLOWED_FILE_TYPES)[number];

export const DEFAULT_ALLOWED_FILE_TYPES: AllowedFileType[] = ["pdf", "docx"];

export interface FileTypeSpec {
  id: AllowedFileType;
  label: string;
  extensions: readonly string[];
  mimeTypes: readonly string[];
  /** Leading magic-byte sequence; null for text-only signature checks */
  signature: readonly number[] | null;
}

export const FILE_TYPE_SPECS: Record<AllowedFileType, FileTypeSpec> = {
  pdf: {
    id: "pdf",
    label: "PDF",
    extensions: ["pdf"],
    mimeTypes: ["application/pdf"],
    signature: [0x25, 0x50, 0x44, 0x46], // %PDF
  },
  docx: {
    id: "docx",
    label: "DOCX",
    extensions: ["docx"],
    mimeTypes: [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ],
    signature: [0x50, 0x4b, 0x03, 0x04], // PK\x03\x04
  },
  pptx: {
    id: "pptx",
    label: "PPTX",
    extensions: ["pptx"],
    mimeTypes: [
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ],
    signature: [0x50, 0x4b, 0x03, 0x04],
  },
  xlsx: {
    id: "xlsx",
    label: "XLSX",
    extensions: ["xlsx"],
    mimeTypes: [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ],
    signature: [0x50, 0x4b, 0x03, 0x04],
  },
  zip: {
    id: "zip",
    label: "ZIP",
    extensions: ["zip"],
    mimeTypes: ["application/zip", "application/x-zip-compressed"],
    signature: [0x50, 0x4b, 0x03, 0x04],
  },
  jpg: {
    id: "jpg",
    label: "JPG",
    extensions: ["jpg", "jpeg"],
    mimeTypes: ["image/jpeg"],
    signature: [0xff, 0xd8, 0xff],
  },
  png: {
    id: "png",
    label: "PNG",
    extensions: ["png"],
    mimeTypes: ["image/png"],
    signature: [0x89, 0x50, 0x4e, 0x47],
  },
  txt: {
    id: "txt",
    label: "TXT",
    extensions: ["txt"],
    mimeTypes: ["text/plain"],
    signature: null,
  },
};
