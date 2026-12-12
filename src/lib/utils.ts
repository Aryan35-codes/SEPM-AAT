import type { AssignmentStatus, Role } from "@prisma/client";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function roleHomePath(role: Role): string {
  switch (role) {
    case "ADMIN":
      return "/admin";
    case "FACULTY":
      return "/faculty";
    case "STUDENT":
      return "/student";
  }
}

export type DerivedSubmissionState =
  | "pending"
  | "submitted"
  | "late"
  | "missing"
  | "graded";

/**
 * Computes the student-facing derived state for an assignment.
 * Matches Section 4 derived state definitions.
 */
export function deriveStudentAssignmentState(params: {
  assignmentStatus: AssignmentStatus;
  dueAt: Date;
  lateUntil: Date | null;
  gradesReleasedAt: Date | null;
  submission: {
    isLate: boolean;
    marks: number | null;
  } | null;
  now?: Date;
}): DerivedSubmissionState {
  const now = params.now ?? new Date();
  const { submission, dueAt, lateUntil, gradesReleasedAt } = params;

  if (submission) {
    if (submission.marks !== null && gradesReleasedAt !== null) {
      return "graded";
    }
    if (submission.isLate) {
      return "late";
    }
    return "submitted";
  }

  const cutoff = lateUntil ?? dueAt;
  if (now.getTime() > cutoff.getTime()) {
    return "missing";
  }

  return "pending";
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

