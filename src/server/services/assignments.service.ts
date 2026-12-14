import "server-only";
import { AssignmentStatus } from "@prisma/client";
import { db } from "@/server/db";
import { recordAuditLog } from "@/server/audit";
import {
  canManageAssignment,
  ForbiddenError,
  type Actor,
} from "@/server/permissions";
import { getStorageDriver } from "@/server/storage";
import {
  ATTACHMENT_MAX_FILES,
  ATTACHMENT_MAX_FILE_SIZE_MB,
  DEFAULT_PAGE_SIZE,
  type AllowedFileType,
} from "@/lib/constants";
import { parseISTInput } from "@/lib/dates";
import {
  extractFileExtension,
  normalizeAllowedFileType,
  validateFileSignature,
} from "@/lib/file-validation";
import type { AssignmentFormInput } from "@/lib/validation/assignments";
import { isGradingOpen } from "./grading.service";
import {
  getManualReminderCooldown,
  notifyAssignmentDeadlineChanged,
  notifyAssignmentPublished,
} from "./notifications.service";

/**
 * Single hook point for Phase 5 publish and deadline-change notifications/emails.
 */
export async function dispatchAssignmentAlertHook(event: {
  type: "PUBLISHED" | "DEADLINE_CHANGED";
  assignmentId: string;
}): Promise<void> {
  if (event.type === "PUBLISHED") {
    await notifyAssignmentPublished(event.assignmentId);
  } else if (event.type === "DEADLINE_CHANGED") {
    await notifyAssignmentDeadlineChanged(event.assignmentId);
  }
}

export type FacultyAssignmentPhaseStatus =
  | "draft"
  | "open"
  | "late_window"
  | "closed";

export function deriveFacultyAssignmentStatus(
  assignment: {
    status: AssignmentStatus;
    dueAt: Date;
    lateUntil: Date | null;
  },
  now: Date = new Date()
): FacultyAssignmentPhaseStatus {
  if (assignment.status === "DRAFT") return "draft";
  if (assignment.status === "CLOSED") return "closed";
  if (now.getTime() <= assignment.dueAt.getTime()) return "open";
  if (
    assignment.lateUntil &&
    now.getTime() <= assignment.lateUntil.getTime()
  ) {
    return "late_window";
  }
  return "closed";
}

function parseDeadlines(input: AssignmentFormInput): {
  dueAt: Date;
  lateUntil: Date | null;
} {
  const dueAt = parseISTInput(input.dueAtIST);
  let lateUntil: Date | null = null;

  if (input.allowLate) {
    if (!input.lateUntilIST) {
      throw new Error("Enter a late submission deadline.");
    }
    lateUntil = parseISTInput(input.lateUntilIST);
    if (lateUntil.getTime() <= dueAt.getTime()) {
      throw new Error(
        "Late submission cutoff must be after the due date and time."
      );
    }
  }

  return { dueAt, lateUntil };
}

async function validateTempAttachments(params: {
  actorId: string;
  tempIds: string[];
  totalAttachmentCount: number;
}) {
  if (params.totalAttachmentCount > ATTACHMENT_MAX_FILES) {
    throw new Error(`You can attach up to ${ATTACHMENT_MAX_FILES} files.`);
  }
  if (params.tempIds.length === 0) return [];

  const uniqueIds = Array.from(new Set(params.tempIds));
  const files = await db.file.findMany({
    where: {
      id: { in: uniqueIds },
      uploadedById: params.actorId,
      assignmentId: null,
      submissionId: null,
    },
  });

  if (files.length !== uniqueIds.length) {
    throw new Error(
      "One or more uploaded attachments expired or could not be found. Upload them again."
    );
  }

  const storage = getStorageDriver();
  const maxBytes = ATTACHMENT_MAX_FILE_SIZE_MB * 1024 * 1024;

  for (const file of files) {
    const ext = extractFileExtension(file.originalName);
    const type = normalizeAllowedFileType(ext);
    if (!type) {
      throw new Error(`Attachment "${file.originalName}" has an unsupported file type.`);
    }
    if (file.sizeBytes > maxBytes) {
      throw new Error(
        `Attachment "${file.originalName}" exceeds the ${ATTACHMENT_MAX_FILE_SIZE_MB} MB limit.`
      );
    }
    if (!(await storage.exists(file.storageKey))) {
      throw new Error(`Attachment "${file.originalName}" is missing from storage.`);
    }
    const head = await storage.readHeadBytes(
      file.storageKey,
      type === "txt" ? Math.min(file.sizeBytes, 65536) : 16
    );
    if (!validateFileSignature(type, head)) {
      throw new Error(
        `Attachment "${file.originalName}" failed file signature validation.`
      );
    }
  }

  return files;
}

export async function listFacultyCoursesForForm(actor: Actor) {
  if (actor.role !== "FACULTY") {
    throw new ForbiddenError();
  }
  return db.course.findMany({
    where: { facultyId: actor.id },
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true, term: true },
  });
}

export async function createAssignment(
  actor: Actor,
  input: AssignmentFormInput,
  publishImmediately: boolean
): Promise<{ ok: true; assignmentId: string } | { ok: false; error: string }> {
  if (actor.role !== "FACULTY") {
    throw new ForbiddenError();
  }

  const course = await db.course.findUnique({
    where: { id: input.courseId },
    select: { id: true, code: true, facultyId: true },
  });
  if (!course || !canManageAssignment(actor, course)) {
    throw new ForbiddenError("You do not teach this course.");
  }

  let dueAt: Date;
  let lateUntil: Date | null;
  try {
    ({ dueAt, lateUntil } = parseDeadlines(input));
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Invalid deadline.",
    };
  }

  const now = new Date();
  if (publishImmediately && dueAt.getTime() <= now.getTime()) {
    return {
      ok: false,
      error: "Due date and time must be in the future to publish.",
    };
  }

  let tempAttachments;
  try {
    tempAttachments = await validateTempAttachments({
      actorId: actor.id,
      tempIds: input.tempAttachmentIds,
      totalAttachmentCount: input.tempAttachmentIds.length,
    });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Invalid attachments.",
    };
  }

  const storage = getStorageDriver();

  const created = await db.$transaction(async (tx) => {
    const assignment = await tx.assignment.create({
      data: {
        courseId: course.id,
        title: input.title,
        instructions: input.instructions,
        maxMarks: input.maxMarks,
        dueAt,
        lateUntil,
        allowedTypes: Array.from(new Set(input.allowedTypes)),
        maxFileSizeMb: input.maxFileSizeMb,
        maxFiles: input.maxFiles,
        status: publishImmediately
          ? AssignmentStatus.PUBLISHED
          : AssignmentStatus.DRAFT,
        createdById: actor.id,
      },
    });

    for (const file of tempAttachments) {
      const ext = extractFileExtension(file.originalName);
      const permanentKey = `attachments/${assignment.id}/${file.id}.${ext}`;
      await storage.moveFile(file.storageKey, permanentKey);
      await tx.file.update({
        where: { id: file.id },
        data: {
          storageKey: permanentKey,
          assignmentId: assignment.id,
        },
      });
    }

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "ASSIGNMENT_CREATED",
        entity: "Assignment",
        entityId: assignment.id,
        meta: {
          courseCode: course.code,
          title: assignment.title,
          status: assignment.status,
        },
      },
      tx
    );

    if (publishImmediately) {
      await recordAuditLog(
        {
          actorId: actor.id,
          action: "ASSIGNMENT_PUBLISHED",
          entity: "Assignment",
          entityId: assignment.id,
          meta: { title: assignment.title, dueAt: dueAt.toISOString() },
        },
        tx
      );
    }

    return assignment;
  });

  if (publishImmediately) {
    await dispatchAssignmentAlertHook({
      type: "PUBLISHED",
      assignmentId: created.id,
    });
  }

  return { ok: true, assignmentId: created.id };
}

export async function updateAssignment(
  actor: Actor,
  assignmentId: string,
  input: AssignmentFormInput
): Promise<{ ok: true } | { ok: false; error: string }> {
  const existing = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      course: { select: { id: true, code: true, facultyId: true } },
      files: true,
      submissions: { select: { id: true, marks: true } },
    },
  });

  if (!existing || !canManageAssignment(actor, existing.course)) {
    throw new ForbiddenError("You do not have access to this assignment.");
  }

  if (existing.status === AssignmentStatus.CLOSED) {
    return { ok: false, error: "Closed assignments cannot be edited." };
  }

  let dueAt: Date;
  let lateUntil: Date | null;
  try {
    ({ dueAt, lateUntil } = parseDeadlines(input));
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Invalid deadline.",
    };
  }

  const now = new Date();
  const hasSubmissions = existing.submissions.length > 0;
  const hasGradedSubmissions = existing.submissions.some(
    (s) => s.marks !== null
  );

  const deadlineChanged =
    dueAt.getTime() !== existing.dueAt.getTime() ||
    (lateUntil?.getTime() ?? null) !== (existing.lateUntil?.getTime() ?? null);

  if (existing.status === AssignmentStatus.PUBLISHED) {
    if (
      dueAt.getTime() !== existing.dueAt.getTime() &&
      dueAt.getTime() <= now.getTime()
    ) {
      return {
        ok: false,
        error: "You cannot move a published assignment's due date into the past.",
      };
    }
    if (lateUntil && lateUntil.getTime() <= now.getTime() && deadlineChanged) {
      return {
        ok: false,
        error: "Late submission cutoff cannot be moved into the past.",
      };
    }

    if (hasSubmissions) {
      const nextTypes = new Set(input.allowedTypes);
      for (const prevType of existing.allowedTypes) {
        if (!nextTypes.has(prevType as AllowedFileType)) {
          return {
            ok: false,
            error: `You cannot remove allowed file type "${prevType.toUpperCase()}" once submissions exist.`,
          };
        }
      }
      if (input.maxFileSizeMb < existing.maxFileSizeMb) {
        return {
          ok: false,
          error: `Max file size cannot be lowered below ${existing.maxFileSizeMb} MB once submissions exist.`,
        };
      }
      if (input.maxFiles < existing.maxFiles) {
        return {
          ok: false,
          error: `Max files cannot be lowered below ${existing.maxFiles} once submissions exist.`,
        };
      }
    }

    if (hasGradedSubmissions && input.maxMarks !== existing.maxMarks) {
      return {
        ok: false,
        error: "Max marks cannot be changed once a submission has been graded.",
      };
    }
  }

  const keepSet = new Set(input.keepAttachmentIds);
  const removedFiles = existing.files.filter((f) => !keepSet.has(f.id));
  const keptCount = existing.files.length - removedFiles.length;

  let tempAttachments;
  try {
    tempAttachments = await validateTempAttachments({
      actorId: actor.id,
      tempIds: input.tempAttachmentIds,
      totalAttachmentCount: keptCount + input.tempAttachmentIds.length,
    });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Invalid attachments.",
    };
  }

  const storage = getStorageDriver();

  await db.$transaction(async (tx) => {
    await tx.assignment.update({
      where: { id: existing.id },
      data: {
        title: input.title,
        instructions: input.instructions,
        maxMarks: input.maxMarks,
        dueAt,
        lateUntil,
        allowedTypes: Array.from(new Set(input.allowedTypes)),
        maxFileSizeMb: input.maxFileSizeMb,
        maxFiles: input.maxFiles,
      },
    });

    if (removedFiles.length > 0) {
      await tx.file.deleteMany({
        where: { id: { in: removedFiles.map((f) => f.id) } },
      });
    }

    for (const file of tempAttachments) {
      const ext = extractFileExtension(file.originalName);
      const permanentKey = `attachments/${existing.id}/${file.id}.${ext}`;
      await storage.moveFile(file.storageKey, permanentKey);
      await tx.file.update({
        where: { id: file.id },
        data: {
          storageKey: permanentKey,
          assignmentId: existing.id,
        },
      });
    }

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "ASSIGNMENT_UPDATED",
        entity: "Assignment",
        entityId: existing.id,
        meta: { title: input.title },
      },
      tx
    );

    if (existing.status === AssignmentStatus.PUBLISHED && deadlineChanged) {
      await recordAuditLog(
        {
          actorId: actor.id,
          action: "ASSIGNMENT_DEADLINE_CHANGED",
          entity: "Assignment",
          entityId: existing.id,
          meta: {
            oldDueAt: existing.dueAt.toISOString(),
            newDueAt: dueAt.toISOString(),
            oldLateUntil: existing.lateUntil?.toISOString() ?? null,
            newLateUntil: lateUntil?.toISOString() ?? null,
          },
        },
        tx
      );
    }
  });

  for (const file of removedFiles) {
    await storage.delete(file.storageKey);
  }

  if (existing.status === AssignmentStatus.PUBLISHED && deadlineChanged) {
    await dispatchAssignmentAlertHook({
      type: "DEADLINE_CHANGED",
      assignmentId: existing.id,
    });
  }

  return { ok: true };
}

export async function publishAssignment(
  actor: Actor,
  assignmentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const existing = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: { course: { select: { facultyId: true, code: true } } },
  });

  if (!existing || !canManageAssignment(actor, existing.course)) {
    throw new ForbiddenError("You do not have access to this assignment.");
  }

  if (existing.status !== AssignmentStatus.DRAFT) {
    return { ok: false, error: "Only draft assignments can be published." };
  }

  if (existing.dueAt.getTime() <= Date.now()) {
    return {
      ok: false,
      error: "Due date and time must be in the future before publishing.",
    };
  }

  await db.$transaction(async (tx) => {
    await tx.assignment.update({
      where: { id: existing.id },
      data: { status: AssignmentStatus.PUBLISHED },
    });

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "ASSIGNMENT_PUBLISHED",
        entity: "Assignment",
        entityId: existing.id,
        meta: {
          title: existing.title,
          courseCode: existing.course.code,
          dueAt: existing.dueAt.toISOString(),
        },
      },
      tx
    );
  });

  await dispatchAssignmentAlertHook({
    type: "PUBLISHED",
    assignmentId: existing.id,
  });

  return { ok: true };
}

export async function closeAssignment(
  actor: Actor,
  assignmentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const existing = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: { course: { select: { facultyId: true } } },
  });

  if (!existing || !canManageAssignment(actor, existing.course)) {
    throw new ForbiddenError("You do not have access to this assignment.");
  }

  if (existing.status !== AssignmentStatus.PUBLISHED) {
    return {
      ok: false,
      error: "Only published assignments can be closed.",
    };
  }

  await db.$transaction(async (tx) => {
    await tx.assignment.update({
      where: { id: existing.id },
      data: { status: AssignmentStatus.CLOSED },
    });

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "ASSIGNMENT_CLOSED",
        entity: "Assignment",
        entityId: existing.id,
        meta: { title: existing.title },
      },
      tx
    );
  });

  return { ok: true };
}

export async function deleteDraftAssignment(
  actor: Actor,
  assignmentId: string
): Promise<{ ok: true; courseId: string } | { ok: false; error: string }> {
  const existing = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      course: { select: { id: true, facultyId: true } },
      files: true,
      _count: { select: { submissions: true } },
    },
  });

  if (!existing || !canManageAssignment(actor, existing.course)) {
    throw new ForbiddenError("You do not have access to this assignment.");
  }

  if (existing.status !== AssignmentStatus.DRAFT || existing._count.submissions > 0) {
    return {
      ok: false,
      error: "Only draft assignments without submissions can be deleted.",
    };
  }

  await db.$transaction(async (tx) => {
    await tx.file.deleteMany({
      where: { assignmentId: existing.id },
    });
    await tx.assignment.delete({
      where: { id: existing.id },
    });
    await recordAuditLog(
      {
        actorId: actor.id,
        action: "ASSIGNMENT_DELETED",
        entity: "Assignment",
        entityId: existing.id,
        meta: { title: existing.title, courseId: existing.courseId },
      },
      tx
    );
  });

  const storage = getStorageDriver();
  for (const file of existing.files) {
    await storage.delete(file.storageKey);
  }

  return { ok: true, courseId: existing.courseId };
}

export async function getFacultyCoursePageData(
  actor: Actor,
  courseId: string,
  params: { page?: number; pageSize?: number } = {}
) {
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      code: true,
      name: true,
      term: true,
      facultyId: true,
      _count: { select: { enrollments: true } },
    },
  });

  if (!course || !canManageAssignment(actor, course)) {
    throw new ForbiddenError("You do not have access to this course.");
  }

  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE;
  const page = Math.max(1, params.page ?? 1);

  const [totalCount, assignments] = await Promise.all([
    db.assignment.count({ where: { courseId: course.id } }),
    db.assignment.findMany({
      where: { courseId: course.id },
      orderBy: { dueAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        _count: { select: { submissions: true } },
      },
    }),
  ]);

  const now = new Date();

  return {
    course: {
      id: course.id,
      code: course.code,
      name: course.name,
      term: course.term,
      enrolledCount: course._count.enrollments,
    },
    totalCount,
    page,
    pageSize,
    assignments: assignments.map((a) => ({
      id: a.id,
      title: a.title,
      dueAt: a.dueAt,
      lateUntil: a.lateUntil,
      status: a.status,
      phaseStatus: deriveFacultyAssignmentStatus(a, now),
      submittedCount: a._count.submissions,
      enrolledCount: course._count.enrollments,
    })),
  };
}

export type FacultySubmissionFilter =
  | "all"
  | "on_time"
  | "late"
  | "missing"
  | "not_yet_due"
  | "ungraded"
  | "graded";

export async function getFacultyAssignmentDetail(
  actor: Actor,
  assignmentId: string,
  params: {
    statusFilter?: FacultySubmissionFilter;
    page?: number;
    pageSize?: number;
  } = {}
) {
  const assignment = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      course: {
        select: { id: true, code: true, name: true, term: true, facultyId: true },
      },
      files: {
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!assignment || !canManageAssignment(actor, assignment.course)) {
    throw new ForbiddenError("You do not have access to this assignment.");
  }

  const [enrollments, submissions] = await Promise.all([
    db.enrollment.findMany({
      where: { courseId: assignment.courseId },
      orderBy: { student: { rollNumber: "asc" } },
      include: {
        student: {
          select: { id: true, name: true, rollNumber: true, email: true },
        },
      },
    }),
    db.submission.findMany({
      where: { assignmentId: assignment.id },
      include: {
        files: {
          orderBy: { createdAt: "asc" },
          select: { id: true, originalName: true, sizeBytes: true },
        },
      },
    }),
  ]);

  const submissionByStudent = new Map(
    submissions.map((s) => [s.studentId, s])
  );

  const now = new Date();
  const cutoff = assignment.lateUntil ?? assignment.dueAt;
  const pastCutoff =
    assignment.status === AssignmentStatus.CLOSED ||
    now.getTime() > cutoff.getTime();
  const gradingOpen = isGradingOpen(assignment, now);

  const allRows = enrollments.map((enr) => {
    const sub = submissionByStudent.get(enr.studentId) ?? null;
    let studentStatus: "on_time" | "late" | "missing" | "not_yet_due";
    if (sub) {
      studentStatus = sub.isLate ? "late" : "on_time";
    } else if (assignment.status === AssignmentStatus.DRAFT) {
      studentStatus = "not_yet_due";
    } else if (pastCutoff) {
      studentStatus = "missing";
    } else {
      studentStatus = "not_yet_due";
    }

    return {
      studentId: enr.student.id,
      name: enr.student.name,
      rollNumber: enr.student.rollNumber ?? "",
      email: enr.student.email,
      status: studentStatus,
      hasSubmission: Boolean(sub),
      isLate: sub?.isLate ?? false,
      submittedAt: sub?.submittedAt ?? null,
      version: sub?.version ?? null,
      receiptCode: sub?.receiptCode ?? null,
      marks: sub?.marks ?? null,
      feedback: sub?.feedback ?? null,
      gradedAt: sub?.gradedAt ?? null,
      files: sub?.files ?? [],
    };
  });

  const counts = {
    onTime: allRows.filter((r) => r.status === "on_time").length,
    late: allRows.filter((r) => r.status === "late").length,
    missing: allRows.filter((r) => r.status === "missing").length,
    notYetDue: allRows.filter((r) => r.status === "not_yet_due").length,
    graded: allRows.filter((r) => r.hasSubmission && r.marks !== null).length,
    ungraded: allRows.filter((r) => r.hasSubmission && r.marks === null).length,
  };

  const filter = params.statusFilter ?? "all";
  const filteredRows = allRows.filter((r) => {
    if (filter === "all") return true;
    if (filter === "ungraded") return r.hasSubmission && r.marks === null;
    if (filter === "graded") return r.hasSubmission && r.marks !== null;
    return r.status === filter;
  });

  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE;
  const page = Math.max(1, params.page ?? 1);
  const pagedRows = filteredRows.slice((page - 1) * pageSize, page * pageSize);

  const hasSubmissions = submissions.length > 0;
  const hasGradedSubmissions = submissions.some((s) => s.marks !== null);
  const reminderCooldown = await getManualReminderCooldown(assignment.id, now);

  return {
    assignment: {
      id: assignment.id,
      courseId: assignment.courseId,
      courseCode: assignment.course.code,
      courseName: assignment.course.name,
      courseTerm: assignment.course.term,
      title: assignment.title,
      instructions: assignment.instructions,
      maxMarks: assignment.maxMarks,
      dueAt: assignment.dueAt,
      lateUntil: assignment.lateUntil,
      allowedTypes: assignment.allowedTypes as AllowedFileType[],
      maxFileSizeMb: assignment.maxFileSizeMb,
      maxFiles: assignment.maxFiles,
      status: assignment.status,
      gradesReleasedAt: assignment.gradesReleasedAt,
      phaseStatus: deriveFacultyAssignmentStatus(assignment, now),
      attachments: assignment.files.map((f) => ({
        id: f.id,
        originalName: f.originalName,
        sizeBytes: f.sizeBytes,
      })),
    },
    gradingOpen,
    reminderCooldown,
    hasSubmissions,
    hasGradedSubmissions,
    counts,
    totalCount: filteredRows.length,
    page,
    pageSize,
    statusFilter: filter,
    rows: pagedRows,
    allRows,
  };
}

