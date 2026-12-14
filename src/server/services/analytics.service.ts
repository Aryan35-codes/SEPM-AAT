import "server-only";
import { AssignmentStatus, Role } from "@prisma/client";
import { db } from "@/server/db";
import {
  canViewCourseAsFaculty,
  ForbiddenError,
  isAdmin,
  isFaculty,
  isStudent,
  type Actor,
} from "@/server/permissions";
import { deriveStudentAssignmentState } from "@/lib/utils";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CourseAnalyticsRow {
  courseId: string;
  code: string;
  name: string;
  facultyName: string;
  enrolledCount: number;
  closedOrPastAssignments: number;
  expectedSubmissions: number;
  submittedCount: number;
  lateCount: number;
  missingCount: number;
  submissionRatePct: number;
  lateRatePct: number;
  missingRatePct: number;
}

export interface FacultyTurnaroundRow {
  facultyId: string;
  name: string;
  email: string;
  releasedCount: number;
  avgTurnaroundDays: number | null;
}

export interface ActiveUsersByRoleRow {
  role: string;
  activeCount: number;
  inactiveCount: number;
}

export async function getAdminAnalytics(
  actor: Actor,
  now: Date = new Date()
) {
  if (!isAdmin(actor)) {
    throw new ForbiddenError();
  }

  const [courses, facultyUsers, roleCounts] = await Promise.all([
    db.course.findMany({
      orderBy: { code: "asc" },
      include: {
        faculty: { select: { id: true, name: true } },
        _count: { select: { enrollments: true } },
        assignments: {
          where: { status: { not: AssignmentStatus.DRAFT } },
          include: {
            submissions: {
              select: { isLate: true },
            },
          },
        },
      },
    }),
    db.user.findMany({
      where: { role: Role.FACULTY },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        coursesTaught: {
          select: {
            assignments: {
              where: { gradesReleasedAt: { not: null } },
              select: {
                dueAt: true,
                lateUntil: true,
                gradesReleasedAt: true,
              },
            },
          },
        },
      },
    }),
    db.user.groupBy({
      by: ["role", "isActive"],
      _count: { _all: true },
    }),
  ]);

  const courseRows: CourseAnalyticsRow[] = courses.map((course) => {
    const enrolledCount = course._count.enrollments;
    const pastOrClosed = course.assignments.filter((a) => {
      const cutoff = a.lateUntil ?? a.dueAt;
      return (
        a.status === AssignmentStatus.CLOSED ||
        now.getTime() > cutoff.getTime()
      );
    });

    const expected = pastOrClosed.length * enrolledCount;
    let submitted = 0;
    let late = 0;

    for (const a of pastOrClosed) {
      submitted += a.submissions.length;
      late += a.submissions.filter((s) => s.isLate).length;
    }

    const missing = Math.max(0, expected - submitted);
    const submissionRatePct =
      expected > 0 ? Math.round((submitted / expected) * 100) : 0;
    const lateRatePct =
      expected > 0 ? Math.round((late / expected) * 100) : 0;
    const missingRatePct =
      expected > 0 ? Math.round((missing / expected) * 100) : 0;

    return {
      courseId: course.id,
      code: course.code,
      name: course.name,
      facultyName: course.faculty.name,
      enrolledCount,
      closedOrPastAssignments: pastOrClosed.length,
      expectedSubmissions: expected,
      submittedCount: submitted,
      lateCount: late,
      missingCount: missing,
      submissionRatePct,
      lateRatePct,
      missingRatePct,
    };
  });

  const facultyTurnaround: FacultyTurnaroundRow[] = facultyUsers.map((f) => {
    const released = f.coursesTaught.flatMap((c) => c.assignments);
    if (released.length === 0) {
      return {
        facultyId: f.id,
        name: f.name,
        email: f.email,
        releasedCount: 0,
        avgTurnaroundDays: null,
      };
    }

    let totalDays = 0;
    for (const a of released) {
      const cutoff = a.lateUntil ?? a.dueAt;
      const releasedAt = a.gradesReleasedAt!;
      const diffDays = (releasedAt.getTime() - cutoff.getTime()) / DAY_MS;
      totalDays += Math.max(0, diffDays);
    }

    return {
      facultyId: f.id,
      name: f.name,
      email: f.email,
      releasedCount: released.length,
      avgTurnaroundDays: Number((totalDays / released.length).toFixed(1)),
    };
  });

  const roleLabels: Record<Role, string> = {
    ADMIN: "Administrator",
    FACULTY: "Faculty",
    STUDENT: "Student",
  };

  const usersByRole: ActiveUsersByRoleRow[] = (
    [Role.ADMIN, Role.FACULTY, Role.STUDENT] as Role[]
  ).map((role) => {
    const active =
      roleCounts.find((r) => r.role === role && r.isActive)?._count._all ?? 0;
    const inactive =
      roleCounts.find((r) => r.role === role && !r.isActive)?._count._all ?? 0;
    return {
      role: roleLabels[role],
      activeCount: active,
      inactiveCount: inactive,
    };
  });

  return {
    courseRows,
    facultyTurnaround,
    usersByRole,
  };
}

export interface FacultyAssignmentAnalyticsRow {
  assignmentId: string;
  title: string;
  dueAt: Date;
  maxMarks: number;
  onTimeCount: number;
  lateCount: number;
  missingCount: number;
  averageMarks: number | null;
  gradedCount: number;
  submittedCount: number;
}

export interface AtRiskStudentRow {
  studentId: string;
  name: string;
  rollNumber: string;
  email: string;
  missingCount: number;
}

export async function getFacultyCourseAnalytics(
  actor: Actor,
  courseId: string,
  now: Date = new Date()
) {
  if (!isFaculty(actor)) {
    throw new ForbiddenError();
  }

  const course = await db.course.findUnique({
    where: { id: courseId },
    include: {
      enrollments: {
        include: {
          student: {
            select: {
              id: true,
              name: true,
              rollNumber: true,
              email: true,
              isActive: true,
            },
          },
        },
      },
      assignments: {
        where: { status: { not: AssignmentStatus.DRAFT } },
        orderBy: { dueAt: "asc" },
        include: {
          submissions: {
            select: {
              studentId: true,
              isLate: true,
              marks: true,
            },
          },
        },
      },
    },
  });

  if (!course || !canViewCourseAsFaculty(actor, course)) {
    throw new ForbiddenError("You do not have access to this course.");
  }

  const enrolledStudents = course.enrollments.map((e) => e.student);
  const enrolledIds = new Set(enrolledStudents.map((s) => s.id));
  const missingByStudent = new Map<string, number>();

  const assignmentRows: FacultyAssignmentAnalyticsRow[] = course.assignments.map(
    (a) => {
      const cutoff = a.lateUntil ?? a.dueAt;
      const pastCutoff =
        a.status === AssignmentStatus.CLOSED ||
        now.getTime() > cutoff.getTime();

      const subs = a.submissions.filter((s) => enrolledIds.has(s.studentId));
      const submittedSet = new Set(subs.map((s) => s.studentId));
      const onTimeCount = subs.filter((s) => !s.isLate).length;
      const lateCount = subs.filter((s) => s.isLate).length;

      let missingCount = 0;
      if (pastCutoff) {
        for (const stu of enrolledStudents) {
          if (!submittedSet.has(stu.id)) {
            missingCount++;
            missingByStudent.set(
              stu.id,
              (missingByStudent.get(stu.id) ?? 0) + 1
            );
          }
        }
      }

      const graded = subs.filter((s) => s.marks !== null);
      const averageMarks =
        graded.length > 0
          ? Number(
              (
                graded.reduce((sum, s) => sum + (s.marks ?? 0), 0) /
                graded.length
              ).toFixed(1)
            )
          : null;

      return {
        assignmentId: a.id,
        title: a.title,
        dueAt: a.dueAt,
        maxMarks: a.maxMarks,
        onTimeCount,
        lateCount,
        missingCount,
        averageMarks,
        gradedCount: graded.length,
        submittedCount: subs.length,
      };
    }
  );

  const atRiskStudents: AtRiskStudentRow[] = enrolledStudents
    .map((s) => ({
      studentId: s.id,
      name: s.name,
      rollNumber: s.rollNumber ?? "",
      email: s.email,
      missingCount: missingByStudent.get(s.id) ?? 0,
    }))
    .filter((s) => s.missingCount >= 2)
    .sort((a, b) => b.missingCount - a.missingCount);

  return {
    assignmentRows,
    atRiskStudents,
  };
}

export interface StudentGradeTrendRow {
  assignmentId: string;
  courseCode: string;
  title: string;
  marks: number;
  maxMarks: number;
  percentage: number;
  releasedAt: Date;
}

export async function getStudentAnalytics(
  actor: Actor,
  now: Date = new Date()
) {
  if (!isStudent(actor)) {
    throw new ForbiddenError();
  }

  const enrollments = await db.enrollment.findMany({
    where: { studentId: actor.id },
    include: {
      course: {
        include: {
          assignments: {
            where: { status: { not: AssignmentStatus.DRAFT } },
            include: {
              submissions: {
                where: { studentId: actor.id },
                select: { isLate: true, marks: true },
              },
            },
          },
        },
      },
    },
  });

  let pendingCount = 0;
  let submittedCount = 0;
  let missingCount = 0;

  const upcomingDeadlines: Array<{
    id: string;
    courseCode: string;
    title: string;
    dueAt: Date;
  }> = [];

  const gradeTrend: StudentGradeTrendRow[] = [];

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

      if (derived === "pending") {
        pendingCount++;
        if (a.dueAt.getTime() > now.getTime()) {
          upcomingDeadlines.push({
            id: a.id,
            courseCode: enr.course.code,
            title: a.title,
            dueAt: a.dueAt,
          });
        }
      } else if (derived === "missing") {
        missingCount++;
      } else {
        submittedCount++;
      }

      if (a.gradesReleasedAt && sub && sub.marks !== null) {
        gradeTrend.push({
          assignmentId: a.id,
          courseCode: enr.course.code,
          title: a.title,
          marks: sub.marks,
          maxMarks: a.maxMarks,
          percentage: Math.round((sub.marks / a.maxMarks) * 100),
          releasedAt: a.gradesReleasedAt,
        });
      }
    }
  }

  upcomingDeadlines.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  gradeTrend.sort((a, b) => a.releasedAt.getTime() - b.releasedAt.getTime());

  return {
    counts: {
      pending: pendingCount,
      submitted: submittedCount,
      missing: missingCount,
    },
    nextThreeDeadlines: upcomingDeadlines.slice(0, 3),
    gradeTrend,
  };
}

