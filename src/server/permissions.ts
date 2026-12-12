import "server-only";
import type { Assignment, Course, File, Role, Submission } from "@prisma/client";

export interface Actor {
  id: string;
  role: Role;
  email: string;
  name: string;
  rollNumber?: string | null;
}

export class ForbiddenError extends Error {
  constructor(message = "You do not have permission to perform this action.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export function isAdmin(actor: Actor): boolean {
  return actor.role === "ADMIN";
}

export function isFaculty(actor: Actor): boolean {
  return actor.role === "FACULTY";
}

export function isStudent(actor: Actor): boolean {
  return actor.role === "STUDENT";
}

export function requireRole(actor: Actor | null, allowed: Role[]): Actor {
  if (!actor) {
    throw new ForbiddenError("Authentication is required.");
  }
  if (!allowed.includes(actor.role)) {
    throw new ForbiddenError();
  }
  return actor;
}

export function canManageFaculty(actor: Actor): boolean {
  return actor.role === "ADMIN";
}

export function canManageCourses(actor: Actor): boolean {
  return actor.role === "ADMIN";
}

export function canViewCourseAsFaculty(
  actor: Actor,
  course: Pick<Course, "facultyId">
): boolean {
  return actor.role === "FACULTY" && course.facultyId === actor.id;
}

export function canManageCourseStudents(
  actor: Actor,
  course: Pick<Course, "facultyId">
): boolean {
  return canViewCourseAsFaculty(actor, course);
}

export function canManageAssignment(
  actor: Actor,
  course: Pick<Course, "facultyId">
): boolean {
  return canViewCourseAsFaculty(actor, course);
}

export function canGradeAssignment(
  actor: Actor,
  course: Pick<Course, "facultyId">
): boolean {
  return canViewCourseAsFaculty(actor, course);
}

export function canViewAssignmentAsStudent(
  actor: Actor,
  assignment: Pick<Assignment, "status">,
  isEnrolled: boolean
): boolean {
  return (
    actor.role === "STUDENT" &&
    isEnrolled &&
    assignment.status !== "DRAFT"
  );
}

export function canSubmitToAssignment(
  actor: Actor,
  assignment: Pick<Assignment, "status" | "dueAt" | "lateUntil">,
  isEnrolled: boolean,
  now: Date = new Date()
): { allowed: boolean; reason?: string; isLate: boolean } {
  if (actor.role !== "STUDENT" || !isEnrolled) {
    return { allowed: false, reason: "You are not enrolled in this course.", isLate: false };
  }
  if (assignment.status !== "PUBLISHED") {
    return { allowed: false, reason: "This assignment is closed for submissions.", isLate: false };
  }
  const cutoff = assignment.lateUntil ?? assignment.dueAt;
  if (now.getTime() > cutoff.getTime()) {
    return { allowed: false, reason: "The submission deadline has passed.", isLate: false };
  }
  const isLate = now.getTime() > assignment.dueAt.getTime();
  return { allowed: true, isLate };
}

export function canViewSubmission(
  actor: Actor,
  submission: Pick<Submission, "studentId">,
  course: Pick<Course, "facultyId">
): boolean {
  if (actor.role === "FACULTY" && course.facultyId === actor.id) {
    return true;
  }
  if (actor.role === "STUDENT" && submission.studentId === actor.id) {
    return true;
  }
  return false;
}

export function canDownloadFile(
  actor: Actor,
  file: Pick<File, "assignmentId" | "submissionId" | "uploadedById">,
  context: {
    courseFacultyId?: string | null;
    isEnrolledStudent?: boolean;
    assignmentStatus?: Assignment["status"];
    submissionStudentId?: string | null;
  }
): boolean {
  if (actor.role === "ADMIN") {
    return true;
  }
  if (!file.assignmentId && !file.submissionId) {
    return file.uploadedById === actor.id;
  }
  if (actor.role === "FACULTY" && context.courseFacultyId === actor.id) {
    return true;
  }
  if (actor.role === "STUDENT") {
    if (file.submissionId && context.submissionStudentId === actor.id) {
      return true;
    }
    if (
      file.assignmentId &&
      context.isEnrolledStudent &&
      context.assignmentStatus &&
      context.assignmentStatus !== "DRAFT"
    ) {
      return true;
    }
  }
  return false;
}

