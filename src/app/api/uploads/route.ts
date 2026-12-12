import { NextResponse, type NextRequest } from "next/server";
import crypto from "node:crypto";
import path from "node:path";
import { getCurrentActor } from "@/server/auth";
import { db } from "@/server/db";
import { canManageAssignment } from "@/server/permissions";
import { getStorageDriver } from "@/server/storage";
import {
  extractMultipartBoundary,
  parseMultipartStream,
} from "@/server/storage/multipart";
import {
  ALLOWED_FILE_TYPES,
  ATTACHMENT_MAX_FILES,
  ATTACHMENT_MAX_FILE_SIZE_MB,
  FILE_TYPE_SPECS,
  type AllowedFileType,
} from "@/lib/constants";
import { formatIST } from "@/lib/dates";
import {
  extractFileExtension,
  normalizeAllowedFileType,
  validateFileSignature,
} from "@/lib/file-validation";

class UploadValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function POST(req: NextRequest) {
  const actor = await getCurrentActor();
  if (!actor) {
    return NextResponse.json(
      { error: "Authentication is required." },
      { status: 401 }
    );
  }

  const boundary = extractMultipartBoundary(req.headers.get("content-type"));
  if (!boundary || !req.body) {
    return NextResponse.json(
      { error: "Upload must be multipart/form-data." },
      { status: 400 }
    );
  }

  const fields: Record<string, string> = {
    scope: req.nextUrl.searchParams.get("scope") ?? "",
    assignmentId: req.nextUrl.searchParams.get("assignmentId") ?? "",
    courseId: req.nextUrl.searchParams.get("courseId") ?? "",
  };

  let uploadedResult: {
    fileId: string;
    originalName: string;
    sizeBytes: number;
    mimeType: string;
  } | null = null;

  const storage = getStorageDriver();

  try {
    await parseMultipartStream({
      body: req.body,
      boundary,
      onField(name, value) {
        if (!fields[name]) {
          fields[name] = value;
        }
      },
      async onFile(part) {
        if (uploadedResult) {
          throw new UploadValidationError(
            "Upload one file per request.",
            400
          );
        }

        const safeOriginalName = path.basename(part.originalName || "file").trim();
        const rawExt = extractFileExtension(safeOriginalName);
        const normalizedType = normalizeAllowedFileType(rawExt);
        if (!normalizedType) {
          throw new UploadValidationError(
            `File type ".${rawExt || "unknown"}" is not supported.`,
            400
          );
        }

        const scope = fields.scope;
        let allowedTypes: readonly AllowedFileType[] = ALLOWED_FILE_TYPES;
        let maxFileSizeMb = ATTACHMENT_MAX_FILE_SIZE_MB;

        if (scope === "submission") {
          if (actor.role !== "STUDENT") {
            throw new UploadValidationError(
              "Only students can upload assignment submissions.",
              403
            );
          }
          const assignmentId = fields.assignmentId;
          if (!assignmentId) {
            throw new UploadValidationError("Assignment ID is required.", 400);
          }

          const assignment = await db.assignment.findUnique({
            where: { id: assignmentId },
            select: {
              id: true,
              courseId: true,
              status: true,
              dueAt: true,
              lateUntil: true,
              allowedTypes: true,
              maxFileSizeMb: true,
              maxFiles: true,
            },
          });

          if (!assignment) {
            throw new UploadValidationError("Assignment not found.", 404);
          }

          const enrollment = await db.enrollment.findUnique({
            where: {
              courseId_studentId: {
                courseId: assignment.courseId,
                studentId: actor.id,
              },
            },
            select: { id: true },
          });

          if (!enrollment) {
            throw new UploadValidationError(
              "You are not enrolled in this course.",
              403
            );
          }

          const now = new Date();
          const cutoff = assignment.lateUntil ?? assignment.dueAt;
          if (assignment.status !== "PUBLISHED" || now.getTime() > cutoff.getTime()) {
            throw new UploadValidationError(
              `Submissions for this assignment closed at ${formatIST(cutoff)}. Contact your faculty if you need an extension.`,
              403
            );
          }

          allowedTypes = assignment.allowedTypes as AllowedFileType[];
          maxFileSizeMb = assignment.maxFileSizeMb;

          const existingTempCount = Number(fields.queuedCount || "0");
          if (existingTempCount > assignment.maxFiles) {
            throw new UploadValidationError(
              `You can attach at most ${assignment.maxFiles} files for this assignment.`,
              400
            );
          }
        } else if (scope === "attachment") {
          if (actor.role !== "FACULTY") {
            throw new UploadValidationError(
              "Only faculty can upload assignment attachments.",
              403
            );
          }
          const courseId = fields.courseId;
          if (!courseId) {
            throw new UploadValidationError("Course ID is required.", 400);
          }
          const course = await db.course.findUnique({
            where: { id: courseId },
            select: { id: true, facultyId: true },
          });
          if (!course || !canManageAssignment(actor, course)) {
            throw new UploadValidationError(
              "You do not have permission to upload attachments for this course.",
              403
            );
          }
          const existingCount = Number(fields.queuedCount || "0");
          if (existingCount > ATTACHMENT_MAX_FILES) {
            throw new UploadValidationError(
              `You can attach at most ${ATTACHMENT_MAX_FILES} files.`,
              400
            );
          }
        } else {
          throw new UploadValidationError("Invalid upload scope.", 400);
        }

        if (!allowedTypes.includes(normalizedType)) {
          throw new UploadValidationError(
            `${normalizedType.toUpperCase()} files are not allowed here. Allowed: ${allowedTypes.map((t) => t.toUpperCase()).join(", ")}.`,
            400
          );
        }

        const maxBytes = maxFileSizeMb * 1024 * 1024;
        const tempId = crypto.randomUUID().replace(/-/g, "");
        const storageKey = `tmp/${actor.id}/${tempId}.${rawExt}`;

        let sizeBytes = 0;
        try {
          const saved = await storage.saveStream(storageKey, part.stream, maxBytes);
          sizeBytes = saved.sizeBytes;
        } catch (err) {
          throw new UploadValidationError(
            err instanceof Error && err.message.includes("maximum")
              ? `This file exceeds the ${maxFileSizeMb} MB limit.`
              : "Upload failed while writing file.",
            400
          );
        }

        if (sizeBytes === 0) {
          await storage.delete(storageKey);
          throw new UploadValidationError("The uploaded file is empty.", 400);
        }

        const headMax = normalizedType === "txt" ? Math.min(sizeBytes, 65536) : 16;
        const headBytes = await storage.readHeadBytes(storageKey, headMax);
        if (!validateFileSignature(normalizedType, headBytes)) {
          await storage.delete(storageKey);
          throw new UploadValidationError(
            `This file does not match a valid ${normalizedType.toUpperCase()} file signature.`,
            400
          );
        }

        const canonicalMime =
          FILE_TYPE_SPECS[normalizedType].mimeTypes[0] ?? part.contentType;

        const record = await db.file.create({
          data: {
            storageKey,
            originalName: safeOriginalName,
            mimeType: canonicalMime,
            sizeBytes,
            uploadedById: actor.id,
          },
        });

        uploadedResult = {
          fileId: record.id,
          originalName: record.originalName,
          sizeBytes: record.sizeBytes,
          mimeType: record.mimeType,
        };
      },
    });

    if (!uploadedResult) {
      return NextResponse.json(
        { error: "No file was included in the upload request." },
        { status: 400 }
      );
    }

    return NextResponse.json(uploadedResult, { status: 200 });
  } catch (error) {
    if (error instanceof UploadValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to process upload.",
      },
      { status: 400 }
    );
  }
}

