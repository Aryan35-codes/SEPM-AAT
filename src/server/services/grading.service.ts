import "server-only";
import { AssignmentStatus } from "@prisma/client";
import { db } from "@/server/db";
import { recordAuditLog } from "@/server/audit";
import {
  canGradeAssignment,
  ForbiddenError,
  type Actor,
} from "@/server/permissions";
import { notifyGradesReleased } from "@/server/services/notifications.service";
import type { SaveGradeInput } from "@/lib/validation/grading";

/**
 * Phase 5 hook point for grade-release notifications and emails.
 */
export async function dispatchGradesReleasedHook(
  assignmentId: string
): Promise<void> {
  await notifyGradesReleased(assignmentId);
}

export function isGradingOpen(
  assignment: {
    status: AssignmentStatus;
    dueAt: Date;
    lateUntil: Date | null;
  },
  now: Date = new Date()
): boolean {
  if (assignment.status === AssignmentStatus.DRAFT) return false;
  if (assignment.status === AssignmentStatus.CLOSED) return true;
  const cutoff = assignment.lateUntil ?? assignment.dueAt;
  return now.getTime() > cutoff.getTime();
}

export async function saveGrade(
  actor: Actor,
  input: SaveGradeInput,
  now: Date = new Date()
): Promise<
  | { ok: true; gradedAt: Date }
  | { ok: false; error: string }
> {
  const assignment = await db.assignment.findUnique({
    where: { id: input.assignmentId },
    include: {
      course: { select: { id: true, facultyId: true } },
    },
  });

  if (!assignment || !canGradeAssignment(actor, assignment.course)) {
    throw new ForbiddenError("You do not have permission to grade this assignment.");
  }

  if (!isGradingOpen(assignment, now)) {
    return {
      ok: false,
      error: "Grading opens after the submission cutoff or when you close the assignment.",
    };
  }

  if (input.marks > assignment.maxMarks) {
    return {
      ok: false,
      error: `Marks cannot exceed ${assignment.maxMarks}.`,
    };
  }

  const submission = await db.submission.findUnique({
    where: {
      assignmentId_studentId: {
        assignmentId: assignment.id,
        studentId: input.studentId,
      },
    },
    select: {
      id: true,
      marks: true,
      feedback: true,
    },
  });

  if (!submission) {
    return {
      ok: false,
      error: "Missing students did not submit work and cannot be graded.",
    };
  }

  const normalizedFeedback = input.feedback.trim() || null;

  await db.$transaction(async (tx) => {
    await tx.submission.update({
      where: { id: submission.id },
      data: {
        marks: input.marks,
        feedback: normalizedFeedback,
        gradedAt: now,
        gradedById: actor.id,
      },
    });

    if (assignment.gradesReleasedAt !== null) {
      await recordAuditLog(
        {
          actorId: actor.id,
          action: "GRADE_UPDATED",
          entity: "Submission",
          entityId: submission.id,
          meta: {
            assignmentId: assignment.id,
            studentId: input.studentId,
            oldMarks: submission.marks,
            newMarks: input.marks,
            oldFeedback: submission.feedback,
            newFeedback: normalizedFeedback,
          },
        },
        tx
      );
    }
  });

  return { ok: true, gradedAt: now };
}

export async function releaseGrades(
  actor: Actor,
  assignmentId: string,
  now: Date = new Date()
): Promise<{ ok: true } | { ok: false; error: string }> {
  const assignment = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      course: { select: { id: true, facultyId: true } },
    },
  });

  if (!assignment || !canGradeAssignment(actor, assignment.course)) {
    throw new ForbiddenError("You do not have permission to release grades for this assignment.");
  }

  if (!isGradingOpen(assignment, now)) {
    return {
      ok: false,
      error: "Close the assignment or wait until the submission cutoff before releasing grades.",
    };
  }

  if (assignment.gradesReleasedAt !== null) {
    return { ok: false, error: "Grades have already been released." };
  }

  await db.$transaction(async (tx) => {
    await tx.assignment.update({
      where: { id: assignment.id },
      data: { gradesReleasedAt: now },
    });

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "GRADES_RELEASED",
        entity: "Assignment",
        entityId: assignment.id,
        meta: { releasedAt: now.toISOString() },
      },
      tx
    );
  });

  await dispatchGradesReleasedHook(assignment.id);

  return { ok: true };
}

export async function getAssignmentSubmissionsForZip(
  actor: Actor,
  assignmentId: string
) {
  const assignment = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      course: { select: { code: true, facultyId: true } },
      submissions: {
        include: {
          student: { select: { name: true, rollNumber: true } },
          files: { orderBy: { createdAt: "asc" } },
        },
      },
    },
  });

  if (!assignment || !canGradeAssignment(actor, assignment.course)) {
    throw new ForbiddenError("You do not have access to download these submissions.");
  }

  const sanitizeSegment = (value: string) =>
    value.replace(/[/\\:*?"<>|]/g, "_").trim();

  return {
    filename: `${sanitizeSegment(assignment.course.code)}-${sanitizeSegment(assignment.title)}.zip`,
    entries: assignment.submissions.map((sub) => {
      const roll = sanitizeSegment(sub.student.rollNumber ?? "NO_ROLL");
      const name = sanitizeSegment(sub.student.name);
      return {
        folderName: `${roll}_${name}`,
        files: sub.files.map((f) => ({
          storageKey: f.storageKey,
          originalName: sanitizeSegment(f.originalName),
        })),
      };
    }),
  };
}

