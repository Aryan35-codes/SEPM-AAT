import "server-only";
import { db } from "@/server/db";
import { recordAuditLog } from "@/server/audit";
import {
  canManageCourses,
  ForbiddenError,
  type Actor,
} from "@/server/permissions";
import { DEFAULT_PAGE_SIZE } from "@/lib/constants";
import type {
  CreateCourseInput,
  UpdateCourseInput,
} from "@/lib/validation/courses";

export async function listCoursesForAdmin(
  actor: Actor,
  params: { page?: number; pageSize?: number } = {}
) {
  if (!canManageCourses(actor)) {
    throw new ForbiddenError();
  }

  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE;
  const page = Math.max(1, params.page ?? 1);

  const [totalCount, courses] = await Promise.all([
    db.course.count(),
    db.course.findMany({
      orderBy: { code: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        faculty: { select: { id: true, name: true, email: true, isActive: true } },
        _count: { select: { enrollments: true, assignments: true } },
      },
    }),
  ]);

  return { courses, totalCount, page, pageSize };
}

export async function listActiveFacultyOptions(actor: Actor) {
  if (!canManageCourses(actor)) {
    throw new ForbiddenError();
  }

  return db.user.findMany({
    where: { role: "FACULTY", isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true },
  });
}

export async function createCourse(
  actor: Actor,
  input: CreateCourseInput
): Promise<{ ok: true; courseId: string } | { ok: false; error: string }> {
  if (!canManageCourses(actor)) {
    throw new ForbiddenError();
  }

  const existing = await db.course.findUnique({
    where: { code: input.code },
    select: { id: true },
  });
  if (existing) {
    return {
      ok: false,
      error: `A course with code ${input.code} already exists.`,
    };
  }

  const faculty = await db.user.findUnique({
    where: { id: input.facultyId },
    select: { id: true, role: true, isActive: true },
  });
  if (!faculty || faculty.role !== "FACULTY" || !faculty.isActive) {
    return {
      ok: false,
      error: "Select an active faculty member to assign to this course.",
    };
  }

  const course = await db.$transaction(async (tx) => {
    const created = await tx.course.create({
      data: {
        code: input.code,
        name: input.name,
        term: input.term,
        facultyId: faculty.id,
      },
    });

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "COURSE_CREATED",
        entity: "Course",
        entityId: created.id,
        meta: {
          code: created.code,
          name: created.name,
          term: created.term,
          facultyId: created.facultyId,
        },
      },
      tx
    );

    return created;
  });

  return { ok: true, courseId: course.id };
}

export async function updateCourse(
  actor: Actor,
  input: UpdateCourseInput
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!canManageCourses(actor)) {
    throw new ForbiddenError();
  }

  const existing = await db.course.findUnique({
    where: { id: input.courseId },
    select: { id: true, code: true, name: true, term: true, facultyId: true },
  });
  if (!existing) {
    return { ok: false, error: "Course not found." };
  }

  const faculty = await db.user.findUnique({
    where: { id: input.facultyId },
    select: { id: true, role: true, isActive: true },
  });
  if (!faculty || faculty.role !== "FACULTY" || !faculty.isActive) {
    return {
      ok: false,
      error: "Select an active faculty member to teach this course.",
    };
  }

  await db.$transaction(async (tx) => {
    await tx.course.update({
      where: { id: existing.id },
      data: {
        name: input.name,
        term: input.term,
        facultyId: faculty.id,
      },
    });

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "COURSE_UPDATED",
        entity: "Course",
        entityId: existing.id,
        meta: {
          code: existing.code,
          previous: {
            name: existing.name,
            term: existing.term,
            facultyId: existing.facultyId,
          },
          next: {
            name: input.name,
            term: input.term,
            facultyId: faculty.id,
          },
        },
      },
      tx
    );
  });

  return { ok: true };
}

