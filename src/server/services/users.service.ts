import "server-only";
import { Role } from "@prisma/client";
import { db } from "@/server/db";
import { recordAuditLog } from "@/server/audit";
import {
  canManageCourseStudents,
  canManageFaculty,
  ForbiddenError,
  isAdmin,
  type Actor,
} from "@/server/permissions";
import {
  buildSetPasswordUrl,
  issuePasswordToken,
} from "@/server/services/password-tokens.service";
import { sendMail } from "@/server/email/mailer";
import { buildInviteEmail } from "@/server/email/templates/invite";
import { DEFAULT_PAGE_SIZE } from "@/lib/constants";
import type {
  AddFacultyInput,
  AddStudentInput,
  ImportStudentRowInput,
} from "@/lib/validation/people";
import { z } from "zod";

const emailValidator = z.string().email();

export type AccountStatus = "active" | "invited" | "inactive";

export function deriveUserAccountStatus(user: {
  isActive: boolean;
  passwordHash: string | null;
}): AccountStatus {
  if (!user.isActive) return "inactive";
  if (!user.passwordHash) return "invited";
  return "active";
}

async function dispatchInviteEmail(params: {
  to: string;
  recipientName: string;
  addedByName: string;
  courseName?: string;
  rawToken: string;
}): Promise<void> {
  try {
    await sendMail(
      buildInviteEmail({
        to: params.to,
        recipientName: params.recipientName,
        addedByName: params.addedByName,
        courseName: params.courseName,
        setPasswordUrl: buildSetPasswordUrl(params.rawToken),
      })
    );
  } catch (err) {
    console.error("[mailer] Failed to send invite email:", err);
  }
}

export async function listFacultyForAdmin(
  actor: Actor,
  params: { query?: string; page?: number; pageSize?: number } = {}
) {
  if (!canManageFaculty(actor)) {
    throw new ForbiddenError();
  }

  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE;
  const page = Math.max(1, params.page ?? 1);
  const query = params.query?.trim() ?? "";

  const where = {
    role: Role.FACULTY,
    ...(query
      ? {
          OR: [
            { name: { contains: query, mode: "insensitive" as const } },
            { email: { contains: query, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [totalOverall, totalCount, rows] = await Promise.all([
    db.user.count({ where: { role: Role.FACULTY } }),
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        name: true,
        email: true,
        isActive: true,
        passwordHash: true,
        createdAt: true,
        coursesTaught: {
          orderBy: { code: "asc" },
          select: { id: true, code: true, name: true },
        },
      },
    }),
  ]);

  return {
    totalOverall,
    totalCount,
    page,
    pageSize,
    rows: rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      status: deriveUserAccountStatus(u),
      createdAt: u.createdAt,
      coursesTaught: u.coursesTaught,
    })),
  };
}

export async function addFaculty(
  actor: Actor,
  input: AddFacultyInput
): Promise<{ ok: true; facultyId: string } | { ok: false; error: string }> {
  if (!canManageFaculty(actor)) {
    throw new ForbiddenError();
  }

  const existing = await db.user.findUnique({
    where: { email: input.email },
    select: { id: true, role: true },
  });
  if (existing) {
    return {
      ok: false,
      error: `An account with ${input.email} already exists.`,
    };
  }

  const created = await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash: null,
        role: Role.FACULTY,
        isActive: true,
        createdById: actor.id,
      },
    });

    const { rawToken } = await issuePasswordToken(
      { userId: user.id, purpose: "INVITE" },
      tx
    );

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "FACULTY_ADDED",
        entity: "User",
        entityId: user.id,
        meta: { email: user.email, name: user.name },
      },
      tx
    );

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "INVITE_SENT",
        entity: "User",
        entityId: user.id,
        meta: { email: user.email, role: "FACULTY" },
      },
      tx
    );

    return { user, rawToken };
  });

  await dispatchInviteEmail({
    to: created.user.email,
    recipientName: created.user.name,
    addedByName: actor.name,
    rawToken: created.rawToken,
  });

  return { ok: true, facultyId: created.user.id };
}

export async function resendFacultyInvite(
  actor: Actor,
  facultyId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!canManageFaculty(actor)) {
    throw new ForbiddenError();
  }

  const faculty = await db.user.findUnique({
    where: { id: facultyId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      passwordHash: true,
    },
  });

  if (!faculty || faculty.role !== Role.FACULTY) {
    return { ok: false, error: "Faculty member not found." };
  }
  if (!faculty.isActive) {
    return {
      ok: false,
      error: "Reactivate this faculty member before sending an invite.",
    };
  }
  if (faculty.passwordHash) {
    return {
      ok: false,
      error: "This faculty member has already set a password.",
    };
  }

  const { rawToken } = await db.$transaction(async (tx) => {
    const token = await issuePasswordToken(
      { userId: faculty.id, purpose: "INVITE" },
      tx
    );
    await recordAuditLog(
      {
        actorId: actor.id,
        action: "INVITE_SENT",
        entity: "User",
        entityId: faculty.id,
        meta: { email: faculty.email, resend: true },
      },
      tx
    );
    return token;
  });

  await dispatchInviteEmail({
    to: faculty.email,
    recipientName: faculty.name,
    addedByName: actor.name,
    rawToken,
  });

  return { ok: true };
}

export async function deactivateFaculty(
  actor: Actor,
  facultyId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!canManageFaculty(actor)) {
    throw new ForbiddenError();
  }

  const faculty = await db.user.findUnique({
    where: { id: facultyId },
    select: {
      id: true,
      role: true,
      isActive: true,
      coursesTaught: { select: { code: true } },
    },
  });

  if (!faculty || faculty.role !== Role.FACULTY) {
    return { ok: false, error: "Faculty member not found." };
  }
  if (!faculty.isActive) {
    return { ok: false, error: "This faculty account is already inactive." };
  }
  if (faculty.coursesTaught.length > 0) {
    const codes = faculty.coursesTaught.map((c) => c.code).join(", ");
    return {
      ok: false,
      error: `Reassign this faculty member's courses (${codes}) before deactivating their account.`,
    };
  }

  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: faculty.id },
      data: { isActive: false },
    });
    await recordAuditLog(
      {
        actorId: actor.id,
        action: "FACULTY_DEACTIVATED",
        entity: "User",
        entityId: faculty.id,
      },
      tx
    );
  });

  return { ok: true };
}

export async function reactivateFaculty(
  actor: Actor,
  facultyId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!canManageFaculty(actor)) {
    throw new ForbiddenError();
  }

  const faculty = await db.user.findUnique({
    where: { id: facultyId },
    select: { id: true, role: true, isActive: true },
  });

  if (!faculty || faculty.role !== Role.FACULTY) {
    return { ok: false, error: "Faculty member not found." };
  }
  if (faculty.isActive) {
    return { ok: false, error: "This faculty account is already active." };
  }

  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: faculty.id },
      data: { isActive: true },
    });
    await recordAuditLog(
      {
        actorId: actor.id,
        action: "FACULTY_REACTIVATED",
        entity: "User",
        entityId: faculty.id,
      },
      tx
    );
  });

  return { ok: true };
}

export async function listStudentsForAdmin(
  actor: Actor,
  params: { query?: string; page?: number; pageSize?: number } = {}
) {
  if (!isAdmin(actor)) {
    throw new ForbiddenError();
  }

  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE;
  const page = Math.max(1, params.page ?? 1);
  const query = params.query?.trim() ?? "";

  const where = {
    role: Role.STUDENT,
    ...(query
      ? {
          OR: [
            { name: { contains: query, mode: "insensitive" as const } },
            { email: { contains: query, mode: "insensitive" as const } },
            { rollNumber: { contains: query, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [totalCount, rows] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: [{ isActive: "desc" }, { rollNumber: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        name: true,
        email: true,
        rollNumber: true,
        isActive: true,
        passwordHash: true,
        createdAt: true,
        _count: { select: { enrollments: true } },
      },
    }),
  ]);

  return {
    totalCount,
    page,
    pageSize,
    rows: rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      rollNumber: u.rollNumber ?? "",
      status: deriveUserAccountStatus(u),
      enrollmentCount: u._count.enrollments,
      createdAt: u.createdAt,
    })),
  };
}

export async function setStudentActiveStatusByAdmin(
  actor: Actor,
  studentId: string,
  isActive: boolean
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isAdmin(actor)) {
    throw new ForbiddenError();
  }

  const student = await db.user.findUnique({
    where: { id: studentId },
    select: { id: true, role: true, isActive: true },
  });

  if (!student || student.role !== Role.STUDENT) {
    return { ok: false, error: "Student not found." };
  }

  if (student.isActive === isActive) {
    return {
      ok: false,
      error: isActive
        ? "This student account is already active."
        : "This student account is already deactivated.",
    };
  }

  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: student.id },
      data: { isActive },
    });
    await recordAuditLog(
      {
        actorId: actor.id,
        action: isActive ? "STUDENT_REACTIVATED" : "STUDENT_DEACTIVATED",
        entity: "User",
        entityId: student.id,
      },
      tx
    );
  });

  return { ok: true };
}

export async function listCourseStudents(
  actor: Actor,
  courseId: string,
  params: {
    query?: string;
    sort?: "name" | "rollNumber";
    dir?: "asc" | "desc";
    page?: number;
    pageSize?: number;
  } = {}
) {
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, code: true, name: true, term: true, facultyId: true },
  });

  if (!course || !canManageCourseStudents(actor, course)) {
    throw new ForbiddenError("You do not have access to this course.");
  }

  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE;
  const page = Math.max(1, params.page ?? 1);
  const query = params.query?.trim() ?? "";
  const sort: "name" | "rollNumber" =
    params.sort === "name" ? "name" : "rollNumber";
  const dir: "asc" | "desc" = params.dir === "desc" ? "desc" : "asc";

  const studentFilter = query
    ? {
        OR: [
          { name: { contains: query, mode: "insensitive" as const } },
          { email: { contains: query, mode: "insensitive" as const } },
          { rollNumber: { contains: query, mode: "insensitive" as const } },
        ],
      }
    : undefined;

  const where = {
    courseId: course.id,
    ...(studentFilter ? { student: studentFilter } : {}),
  };

  const [totalOverall, totalCount, enrollments] = await Promise.all([
    db.enrollment.count({ where: { courseId: course.id } }),
    db.enrollment.count({ where }),
    db.enrollment.findMany({
      where,
      orderBy:
        sort === "name"
          ? { student: { name: dir } }
          : { student: { rollNumber: dir } },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            rollNumber: true,
            isActive: true,
            passwordHash: true,
          },
        },
      },
    }),
  ]);

  return {
    course,
    totalOverall,
    totalCount,
    page,
    pageSize,
    sort,
    dir,
    rows: enrollments.map((e) => ({
      enrollmentId: e.id,
      studentId: e.student.id,
      name: e.student.name,
      email: e.student.email,
      rollNumber: e.student.rollNumber ?? "",
      status: deriveUserAccountStatus(e.student),
      enrolledAt: e.createdAt,
    })),
  };
}

export async function addStudentToCourse(
  actor: Actor,
  input: AddStudentInput
): Promise<
  | { ok: true; mode: "created" | "enrolled" | "reactivated" }
  | { ok: false; error: string; needsReactivation?: boolean; studentName?: string }
> {
  const course = await db.course.findUnique({
    where: { id: input.courseId },
    select: { id: true, code: true, name: true, facultyId: true },
  });

  if (!course || !canManageCourseStudents(actor, course)) {
    throw new ForbiddenError("You do not have access to this course.");
  }

  const [byEmail, byRoll] = await Promise.all([
    db.user.findUnique({
      where: { email: input.email },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        rollNumber: true,
        isActive: true,
      },
    }),
    db.user.findFirst({
      where: {
        rollNumber: { equals: input.rollNumber, mode: "insensitive" },
      },
      select: { id: true, name: true, email: true },
    }),
  ]);

  if (byEmail && byEmail.role !== Role.STUDENT) {
    return {
      ok: false,
      error: "This email belongs to a staff account. Use a different email.",
    };
  }

  if (byRoll && byRoll.email !== input.email) {
    return {
      ok: false,
      error: `This roll number belongs to ${byRoll.name} (${byRoll.email}). Check the roll number and try again.`,
    };
  }

  if (byEmail) {
    if (!byEmail.isActive && !input.reactivateIfDeactivated) {
      return {
        ok: false,
        needsReactivation: true,
        studentName: byEmail.name,
        error: `${byEmail.name} (${byEmail.email}) is deactivated. Confirm to reactivate and enroll them.`,
      };
    }

    const existingEnrollment = await db.enrollment.findUnique({
      where: {
        courseId_studentId: { courseId: course.id, studentId: byEmail.id },
      },
      select: { id: true },
    });

    if (existingEnrollment && byEmail.isActive) {
      return {
        ok: false,
        error: `${byEmail.name} is already enrolled in ${course.code}.`,
      };
    }

    const mode = !byEmail.isActive ? "reactivated" : "enrolled";

    await db.$transaction(async (tx) => {
      if (!byEmail.isActive) {
        await tx.user.update({
          where: { id: byEmail.id },
          data: { isActive: true },
        });
      }

      if (!existingEnrollment) {
        await tx.enrollment.create({
          data: { courseId: course.id, studentId: byEmail.id },
        });
      }

      await recordAuditLog(
        {
          actorId: actor.id,
          action: "STUDENT_ADDED",
          entity: "Course",
          entityId: course.id,
          meta: {
            studentId: byEmail.id,
            email: byEmail.email,
            mode,
          },
        },
        tx
      );
    });

    return { ok: true, mode };
  }

  const created = await db.$transaction(async (tx) => {
    const student = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        rollNumber: input.rollNumber,
        passwordHash: null,
        role: Role.STUDENT,
        isActive: true,
        createdById: actor.id,
      },
    });

    await tx.enrollment.create({
      data: { courseId: course.id, studentId: student.id },
    });

    const { rawToken } = await issuePasswordToken(
      { userId: student.id, purpose: "INVITE" },
      tx
    );

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "STUDENT_ADDED",
        entity: "Course",
        entityId: course.id,
        meta: {
          studentId: student.id,
          email: student.email,
          rollNumber: student.rollNumber,
          mode: "created",
        },
      },
      tx
    );

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "INVITE_SENT",
        entity: "User",
        entityId: student.id,
        meta: { email: student.email, courseCode: course.code },
      },
      tx
    );

    return { student, rawToken };
  });

  await dispatchInviteEmail({
    to: created.student.email,
    recipientName: created.student.name,
    addedByName: actor.name,
    courseName: `${course.code} — ${course.name}`,
    rawToken: created.rawToken,
  });

  return { ok: true, mode: "created" };
}

export async function removeStudentFromCourse(
  actor: Actor,
  courseId: string,
  studentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, code: true, facultyId: true },
  });

  if (!course || !canManageCourseStudents(actor, course)) {
    throw new ForbiddenError("You do not have access to this course.");
  }

  const enrollment = await db.enrollment.findUnique({
    where: {
      courseId_studentId: { courseId: course.id, studentId },
    },
    select: { id: true },
  });

  if (!enrollment) {
    return { ok: false, error: "Student is not enrolled in this course." };
  }

  await db.$transaction(async (tx) => {
    await tx.enrollment.delete({
      where: { id: enrollment.id },
    });
    await recordAuditLog(
      {
        actorId: actor.id,
        action: "STUDENT_REMOVED_FROM_COURSE",
        entity: "Course",
        entityId: course.id,
        meta: { studentId },
      },
      tx
    );
  });

  return { ok: true };
}

export type ImportPreviewOutcome = "ADD" | "ENROLL_EXISTING" | "SKIP";

export interface ImportPreviewRow {
  rowNumber: number;
  name: string;
  email: string;
  rollNumber: string;
  outcome: ImportPreviewOutcome;
  reason?: string;
}

export async function previewStudentImport(
  actor: Actor,
  courseId: string,
  rows: ImportStudentRowInput[]
): Promise<{
  courseCode: string;
  courseName: string;
  preview: ImportPreviewRow[];
  counts: { add: number; enrollExisting: number; skip: number };
}> {
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, code: true, name: true, facultyId: true },
  });

  if (!course || !canManageCourseStudents(actor, course)) {
    throw new ForbiddenError("You do not have access to this course.");
  }

  const emails = Array.from(new Set(rows.map((r) => r.email).filter(Boolean)));
  const rolls = Array.from(
    new Set(rows.map((r) => r.rollNumber).filter(Boolean))
  );

  const [existingUsers, existingRollUsers, existingEnrollments] =
    await Promise.all([
      db.user.findMany({
        where: { email: { in: emails } },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          rollNumber: true,
          isActive: true,
        },
      }),
      db.user.findMany({
        where: { rollNumber: { in: rolls } },
        select: { id: true, name: true, email: true, rollNumber: true },
      }),
      db.enrollment.findMany({
        where: { courseId: course.id },
        select: { studentId: true },
      }),
    ]);

  const userByEmail = new Map(existingUsers.map((u) => [u.email, u]));
  const userByRoll = new Map(
    existingRollUsers
      .filter((u) => u.rollNumber)
      .map((u) => [u.rollNumber!.toUpperCase(), u])
  );
  const enrolledStudentIds = new Set(
    existingEnrollments.map((e) => e.studentId)
  );

  const seenEmailsInFile = new Set<string>();
  const seenRollsInFile = new Set<string>();

  const preview: ImportPreviewRow[] = [];

  for (const row of rows) {
    const name = row.name.trim();
    const email = row.email.trim().toLowerCase();
    const rollNumber = row.rollNumber.trim().toUpperCase();

    if (!name || !email || !rollNumber) {
      preview.push({
        rowNumber: row.rowNumber,
        name,
        email,
        rollNumber,
        outcome: "SKIP",
        reason: "Missing required field",
      });
      continue;
    }

    if (!emailValidator.safeParse(email).success) {
      preview.push({
        rowNumber: row.rowNumber,
        name,
        email,
        rollNumber,
        outcome: "SKIP",
        reason: "Invalid email",
      });
      continue;
    }

    if (seenEmailsInFile.has(email) || seenRollsInFile.has(rollNumber)) {
      preview.push({
        rowNumber: row.rowNumber,
        name,
        email,
        rollNumber,
        outcome: "SKIP",
        reason: "Duplicate in file",
      });
      continue;
    }
    seenEmailsInFile.add(email);
    seenRollsInFile.add(rollNumber);

    const existing = userByEmail.get(email);
    if (existing && existing.role !== Role.STUDENT) {
      preview.push({
        rowNumber: row.rowNumber,
        name,
        email,
        rollNumber,
        outcome: "SKIP",
        reason: "Staff email",
      });
      continue;
    }

    const rollOwner = userByRoll.get(rollNumber);
    if (rollOwner && rollOwner.email !== email) {
      preview.push({
        rowNumber: row.rowNumber,
        name,
        email,
        rollNumber,
        outcome: "SKIP",
        reason: `Roll number belongs to ${rollOwner.name} (${rollOwner.email})`,
      });
      continue;
    }

    if (existing) {
      if (!existing.isActive) {
        preview.push({
          rowNumber: row.rowNumber,
          name,
          email,
          rollNumber,
          outcome: "SKIP",
          reason: "Account is deactivated",
        });
        continue;
      }
      if (enrolledStudentIds.has(existing.id)) {
        preview.push({
          rowNumber: row.rowNumber,
          name,
          email,
          rollNumber,
          outcome: "SKIP",
          reason: "Already enrolled in this course",
        });
        continue;
      }

      preview.push({
        rowNumber: row.rowNumber,
        name,
        email,
        rollNumber,
        outcome: "ENROLL_EXISTING",
      });
      continue;
    }

    preview.push({
      rowNumber: row.rowNumber,
      name,
      email,
      rollNumber,
      outcome: "ADD",
    });
  }

  return {
    courseCode: course.code,
    courseName: course.name,
    preview,
    counts: {
      add: preview.filter((r) => r.outcome === "ADD").length,
      enrollExisting: preview.filter((r) => r.outcome === "ENROLL_EXISTING")
        .length,
      skip: preview.filter((r) => r.outcome === "SKIP").length,
    },
  };
}

export async function commitStudentImport(
  actor: Actor,
  courseId: string,
  rows: ImportStudentRowInput[]
): Promise<{
  addedCount: number;
  enrolledExistingCount: number;
  skippedCount: number;
  skippedRows: ImportPreviewRow[];
}> {
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, code: true, name: true, facultyId: true },
  });

  if (!course || !canManageCourseStudents(actor, course)) {
    throw new ForbiddenError("You do not have access to this course.");
  }

  // Re-evaluate against live DB state right before committing
  const evaluated = await previewStudentImport(actor, course.id, rows);
  const toProcess = evaluated.preview.filter(
    (r) => r.outcome === "ADD" || r.outcome === "ENROLL_EXISTING"
  );
  const skippedRows = evaluated.preview.filter((r) => r.outcome === "SKIP");

  const inviteQueue: Array<{
    email: string;
    name: string;
    rawToken: string;
  }> = [];

  let addedCount = 0;
  let enrolledExistingCount = 0;

  await db.$transaction(async (tx) => {
    for (const row of toProcess) {
      if (row.outcome === "ADD") {
        const created = await tx.user.create({
          data: {
            name: row.name,
            email: row.email,
            rollNumber: row.rollNumber,
            passwordHash: null,
            role: Role.STUDENT,
            isActive: true,
            createdById: actor.id,
          },
        });

        await tx.enrollment.create({
          data: { courseId: course.id, studentId: created.id },
        });

        const { rawToken } = await issuePasswordToken(
          { userId: created.id, purpose: "INVITE" },
          tx
        );

        await recordAuditLog(
          {
            actorId: actor.id,
            action: "INVITE_SENT",
            entity: "User",
            entityId: created.id,
            meta: { email: created.email, courseCode: course.code },
          },
          tx
        );

        inviteQueue.push({
          email: created.email,
          name: created.name,
          rawToken,
        });
        addedCount++;
      } else if (row.outcome === "ENROLL_EXISTING") {
        const existing = await tx.user.findUnique({
          where: { email: row.email },
          select: { id: true },
        });
        if (existing) {
          await tx.enrollment.createMany({
            data: [{ courseId: course.id, studentId: existing.id }],
            skipDuplicates: true,
          });
          enrolledExistingCount++;
        }
      }
    }

    await recordAuditLog(
      {
        actorId: actor.id,
        action: "STUDENTS_IMPORTED",
        entity: "Course",
        entityId: course.id,
        meta: {
          added: addedCount,
          enrolledExisting: enrolledExistingCount,
          skipped: skippedRows.length,
        },
      },
      tx
    );
  });

  // Send invite emails only after transaction commits
  for (const invite of inviteQueue) {
    await dispatchInviteEmail({
      to: invite.email,
      recipientName: invite.name,
      addedByName: actor.name,
      courseName: `${course.code} — ${course.name}`,
      rawToken: invite.rawToken,
    });
  }

  return {
    addedCount,
    enrolledExistingCount,
    skippedCount: skippedRows.length,
    skippedRows,
  };
}

