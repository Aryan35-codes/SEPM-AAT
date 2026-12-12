import "server-only";
import crypto from "node:crypto";
import { AssignmentStatus, type Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { recordAuditLog } from "@/server/audit";
import {
  canSubmitToAssignment,
  canViewAssignmentAsStudent,
  ForbiddenError,
  type Actor,
} from "@/server/permissions";
import { getStorageDriver } from "@/server/storage";
import { sendMail } from "@/server/email/mailer";
import { buildSubmissionReceiptEmail } from "@/server/email/templates/submission-receipt";
import { RECEIPT_ALPHABET, type AllowedFileType } from "@/lib/constants";
import { formatIST } from "@/lib/dates";
import {
  extractFileExtension,
  normalizeAllowedFileType,
  validateFileSignature,
} from "@/lib/file-validation";
import { deriveStudentAssignmentState } from "@/lib/utils";

async function generateUniqueReceiptCode(
  courseCode: string,
  tx: Prisma.TransactionClient
): Promise<string> {
  const prefix = courseCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
  for (let attempt = 0; attempt < 10; attempt++) {
    let suffix = "";
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      suffix += RECEIPT_ALPHABET[bytes[i] % RECEIPT_ALPHABET.length];
    }
    const candidate = `${prefix}-${suffix}`;
    const existing = await tx.submission.findUnique({
      where: { receiptCode: candidate },
      select: { id: true },
    });
    if (!existing) {
      return candidate;
    }
  }
  throw new Error("Could not allocate a unique receipt code.");
}

export async function submitAssignment(
  actor: Actor,
  params: {
    assignmentId: string;
    tempFileIds: string[];
    now?: Date;
  }
): Promise<
  | {
      ok: true;
      submissionId: string;
      receiptCode: string;
      submittedAt: Date;
      isLate: boolean;
      version: number;
      files: Array<{ id: string; originalName: string; sizeBytes: number }>;
    }
  | { ok: false; error: string }
> {
  if (actor.role !== "STUDENT") {
    throw new ForbiddenError("Only students can submit assignments.");
  }

  const now = params.now ?? new Date();
  const assignment = await db.assignment.findUnique({
    where: { id: params.assignmentId },
    include: {
      course: { select: { id: true, code: true, name: true } },
    },
  });

  if (!assignment) {
    return { ok: false, error: "Assignment not found." };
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
    throw new ForbiddenError("You are not enrolled in this course.");
  }

  const permission = canSubmitToAssignment(
    actor,
    assignment,
    Boolean(enrollment),
    now
  );

  if (!permission.allowed) {
    const cutoff = assignment.lateUntil ?? assignment.dueAt;
    if (
      assignment.status === AssignmentStatus.CLOSED ||
      now.getTime() > cutoff.getTime()
    ) {
      return {
        ok: false,
        error: `Submissions for this assignment closed at ${formatIST(cutoff)}. Contact your faculty if you need an extension.`,
      };
    }
    return {
      ok: false,
      error: permission.reason ?? "You cannot submit to this assignment.",
    };
  }

  const uniqueFileIds = Array.from(
    new Set(params.tempFileIds.map((id) => id.trim()).filter(Boolean))
  );

  if (uniqueFileIds.length === 0) {
    return { ok: false, error: "Upload at least one file before submitting." };
  }
  if (uniqueFileIds.length > assignment.maxFiles) {
    return {
      ok: false,
      error: `You can submit at most ${assignment.maxFiles} files for this assignment.`,
    };
  }

  const tempFiles = await db.file.findMany({
    where: {
      id: { in: uniqueFileIds },
      uploadedById: actor.id,
      assignmentId: null,
      submissionId: null,
    },
  });

  if (tempFiles.length !== uniqueFileIds.length) {
    return {
      ok: false,
      error: "One or more uploaded files could not be found. Please upload them again.",
    };
  }

  const storage = getStorageDriver();
  const allowedTypes = assignment.allowedTypes as AllowedFileType[];
  const maxBytes = assignment.maxFileSizeMb * 1024 * 1024;

  for (const file of tempFiles) {
    const ext = extractFileExtension(file.originalName);
    const type = normalizeAllowedFileType(ext);
    if (!type || !allowedTypes.includes(type)) {
      return {
        ok: false,
        error: `"${file.originalName}" is not an allowed file type.`,
      };
    }
    if (file.sizeBytes > maxBytes) {
      return {
        ok: false,
        error: `"${file.originalName}" exceeds the ${assignment.maxFileSizeMb} MB limit.`,
      };
    }
    if (!(await storage.exists(file.storageKey))) {
      return {
        ok: false,
        error: `"${file.originalName}" is missing from storage. Upload it again.`,
      };
    }
    const head = await storage.readHeadBytes(
      file.storageKey,
      type === "txt" ? Math.min(file.sizeBytes, 65536) : 16
    );
    if (!validateFileSignature(type, head)) {
      return {
        ok: false,
        error: `"${file.originalName}" failed file signature verification.`,
      };
    }
  }

  const txResult = await db.$transaction(async (tx) => {
    const existing = await tx.submission.findUnique({
      where: {
        assignmentId_studentId: {
          assignmentId: assignment.id,
          studentId: actor.id,
        },
      },
      include: { files: true },
    });

    const receiptCode = await generateUniqueReceiptCode(
      assignment.course.code,
      tx
    );

    if (!existing) {
      const submission = await tx.submission.create({
        data: {
          assignmentId: assignment.id,
          studentId: actor.id,
          submittedAt: now,
          isLate: permission.isLate,
          version: 1,
          receiptCode,
        },
      });

      const movedFiles: Array<{
        id: string;
        originalName: string;
        sizeBytes: number;
      }> = [];

      for (const file of tempFiles) {
        const ext = extractFileExtension(file.originalName);
        const permanentKey = `submissions/${assignment.id}/${actor.id}/v1/${file.id}.${ext}`;
        await storage.moveFile(file.storageKey, permanentKey);
        await tx.file.update({
          where: { id: file.id },
          data: {
            storageKey: permanentKey,
            submissionId: submission.id,
          },
        });
        movedFiles.push({
          id: file.id,
          originalName: file.originalName,
          sizeBytes: file.sizeBytes,
        });
      }

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "SUBMISSION_CREATED",
          entity: "Submission",
          entityId: submission.id,
          meta: {
            assignmentId: assignment.id,
            version: 1,
            receiptCode,
            isLate: permission.isLate,
            files: movedFiles.map((f) => ({
              name: f.originalName,
              sizeBytes: f.sizeBytes,
            })),
          },
        },
        tx
      );

      return {
        submissionId: submission.id,
        receiptCode,
        submittedAt: now,
        isLate: permission.isLate,
        version: 1,
        files: movedFiles,
        oldKeysToDelete: [] as string[],
      };
    }

    const nextVersion = existing.version + 1;
    const oldFilesMeta = existing.files.map((f) => ({
      name: f.originalName,
      sizeBytes: f.sizeBytes,
    }));
    const oldKeysToDelete = existing.files.map((f) => f.storageKey);

    await tx.file.deleteMany({
      where: { submissionId: existing.id },
    });

    await tx.submission.update({
      where: { id: existing.id },
      data: {
        submittedAt: now,
        isLate: permission.isLate,
        version: nextVersion,
        receiptCode,
      },
    });

    const movedFiles: Array<{
      id: string;
      originalName: string;
      sizeBytes: number;
    }> = [];

    for (const file of tempFiles) {
      const ext = extractFileExtension(file.originalName);
      const permanentKey = `submissions/${assignment.id}/${actor.id}/v${nextVersion}/${file.id}.${ext}`;
      await storage.moveFile(file.storageKey, permanentKey);
      await tx.file.update({
        where: { id: file.id },
        data: {
          storageKey: permanentKey,
          submissionId: existing.id,
        },
      });
      movedFiles.push({
        id: file.id,
        originalName: file.originalName,
        sizeBytes: file.sizeBytes,
      });
    }

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "SUBMISSION_REPLACED",
        entity: "Submission",
        entityId: existing.id,
        meta: {
          assignmentId: assignment.id,
          previousVersion: existing.version,
          previousReceiptCode: existing.receiptCode,
          previousFiles: oldFilesMeta,
          newVersion: nextVersion,
          newReceiptCode: receiptCode,
          isLate: permission.isLate,
          newFiles: movedFiles.map((f) => ({
            name: f.originalName,
            sizeBytes: f.sizeBytes,
          })),
        },
      },
      tx
    );

    return {
      submissionId: existing.id,
      receiptCode,
      submittedAt: now,
      isLate: permission.isLate,
      version: nextVersion,
      files: movedFiles,
      oldKeysToDelete,
    };
  });

  // Delete replaced files from disk only after transaction succeeds
  for (const oldKey of txResult.oldKeysToDelete) {
    await storage.delete(oldKey);
  }

  // Send receipt email after transaction commits
  const appUrl = (
    process.env.APP_URL?.trim() || "http://localhost:3000"
  ).replace(/\/+$/, "");

  try {
    await sendMail(
      buildSubmissionReceiptEmail({
        to: actor.email,
        studentName: actor.name,
        courseCode: assignment.course.code,
        courseName: assignment.course.name,
        assignmentTitle: assignment.title,
        assignmentUrl: `${appUrl}/student/assignments/${assignment.id}`,
        receiptCode: txResult.receiptCode,
        submittedAt: txResult.submittedAt,
        isLate: txResult.isLate,
        version: txResult.version,
        files: txResult.files,
      })
    );
  } catch (err) {
    console.error("[mailer] Failed to send submission receipt email:", err);
  }

  return {
    ok: true,
    submissionId: txResult.submissionId,
    receiptCode: txResult.receiptCode,
    submittedAt: txResult.submittedAt,
    isLate: txResult.isLate,
    version: txResult.version,
    files: txResult.files,
  };
}

export interface StudentDashboardRow {
  id: string;
  courseCode: string;
  courseName: string;
  title: string;
  dueAt: Date;
  lateUntil: Date | null;
  status: "pending" | "submitted" | "late" | "missing" | "graded";
  isClosed: boolean;
}

export async function getStudentDashboardData(
  actor: Actor,
  now: Date = new Date()
): Promise<{
  dueSoon: StudentDashboardRow[];
  submitted: StudentDashboardRow[];
  past: StudentDashboardRow[];
}> {
  if (actor.role !== "STUDENT") {
    throw new ForbiddenError();
  }

  const enrollments = await db.enrollment.findMany({
    where: { studentId: actor.id },
    include: {
      course: {
        include: {
          assignments: {
            where: { status: { not: "DRAFT" } },
            include: {
              submissions: {
                where: { studentId: actor.id },
                select: { id: true, isLate: true, marks: true },
              },
            },
          },
        },
      },
    },
  });

  const dueSoon: StudentDashboardRow[] = [];
  const submitted: StudentDashboardRow[] = [];
  const past: StudentDashboardRow[] = [];

  for (const enr of enrollments) {
    for (const a of enr.course.assignments) {
      const sub = a.submissions[0] ?? null;
      const derived = deriveStudentAssignmentState({
        assignmentStatus: a.status,
        dueAt: a.dueAt,
        lateUntil: a.lateUntil,
        gradesReleasedAt: a.gradesReleasedAt,
        submission: sub,
        now,
      });

      const cutoff = a.lateUntil ?? a.dueAt;
      const isClosed =
        a.status === AssignmentStatus.CLOSED || now.getTime() > cutoff.getTime();

      const row: StudentDashboardRow = {
        id: a.id,
        courseCode: enr.course.code,
        courseName: enr.course.name,
        title: a.title,
        dueAt: a.dueAt,
        lateUntil: a.lateUntil,
        status: derived,
        isClosed,
      };

      if (derived === "pending") {
        dueSoon.push(row);
      } else if (sub && !isClosed && derived !== "graded") {
        submitted.push(row);
      } else if (sub && derived !== "graded" && a.status === "PUBLISHED") {
        submitted.push(row);
      } else {
        past.push(row);
      }
    }
  }

  dueSoon.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  submitted.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  past.sort((a, b) => b.dueAt.getTime() - a.dueAt.getTime());

  return { dueSoon, submitted, past };
}

export async function getStudentAssignmentDetail(
  actor: Actor,
  assignmentId: string,
  now: Date = new Date()
) {
  if (actor.role !== "STUDENT") {
    throw new ForbiddenError();
  }

  const assignment = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      course: {
        include: {
          faculty: { select: { name: true, email: true } },
        },
      },
      files: {
        orderBy: { createdAt: "asc" },
      },
      submissions: {
        where: { studentId: actor.id },
        include: {
          files: { orderBy: { createdAt: "asc" } },
        },
      },
    },
  });

  if (!assignment) {
    throw new ForbiddenError("Assignment not found.");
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

  if (
    !canViewAssignmentAsStudent(actor, assignment, Boolean(enrollment))
  ) {
    throw new ForbiddenError("You do not have access to this assignment.");
  }

  const submission = assignment.submissions[0] ?? null;
  const cutoff = assignment.lateUntil ?? assignment.dueAt;
  const submitPermission = canSubmitToAssignment(
    actor,
    assignment,
    Boolean(enrollment),
    now
  );

  const historyLogs = submission
    ? await db.auditLog.findMany({
        where: {
          entity: "Submission",
          entityId: submission.id,
          action: { in: ["SUBMISSION_CREATED", "SUBMISSION_REPLACED"] },
        },
        orderBy: { createdAt: "desc" },
      })
    : [];

  return {
    assignment: {
      id: assignment.id,
      courseCode: assignment.course.code,
      courseName: assignment.course.name,
      facultyName: assignment.course.faculty.name,
      title: assignment.title,
      instructions: assignment.instructions,
      maxMarks: assignment.maxMarks,
      dueAt: assignment.dueAt,
      lateUntil: assignment.lateUntil,
      cutoff,
      allowedTypes: assignment.allowedTypes as AllowedFileType[],
      maxFileSizeMb: assignment.maxFileSizeMb,
      maxFiles: assignment.maxFiles,
      status: assignment.status,
      gradesReleasedAt: assignment.gradesReleasedAt,
      attachments: assignment.files.map((f) => ({
        id: f.id,
        originalName: f.originalName,
        sizeBytes: f.sizeBytes,
      })),
    },
    canSubmit: submitPermission.allowed,
    willBeLateIfSubmittedNow: submitPermission.isLate,
    derivedState: deriveStudentAssignmentState({
      assignmentStatus: assignment.status,
      dueAt: assignment.dueAt,
      lateUntil: assignment.lateUntil,
      gradesReleasedAt: assignment.gradesReleasedAt,
      submission,
      now,
    }),
    submission: submission
      ? {
          id: submission.id,
          submittedAt: submission.submittedAt,
          isLate: submission.isLate,
          version: submission.version,
          receiptCode: submission.receiptCode,
          marks:
            assignment.gradesReleasedAt !== null ? submission.marks : null,
          feedback:
            assignment.gradesReleasedAt !== null ? submission.feedback : null,
          gradedAt:
            assignment.gradesReleasedAt !== null ? submission.gradedAt : null,
          files: submission.files.map((f) => ({
            id: f.id,
            originalName: f.originalName,
            sizeBytes: f.sizeBytes,
          })),
        }
      : null,
    history: historyLogs.map((log) => ({
      id: log.id,
      action: log.action,
      createdAt: log.createdAt,
      meta: log.meta as Record<string, unknown> | null,
    })),
  };
}

