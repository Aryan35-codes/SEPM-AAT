import "server-only";
import { AssignmentStatus, Prisma, ReminderWindow } from "@prisma/client";
import { db } from "@/server/db";
import { createNotificationAndEmail } from "@/server/services/notifications.service";
import { formatIST } from "@/lib/dates";

const HOUR_MS = 60 * 60 * 1000;

export interface ReminderRunSummary {
  checkedAssignments: number;
  notificationsCreated: number;
}

async function tryClaimReminderLog(
  assignmentId: string,
  userId: string,
  window: ReminderWindow
): Promise<boolean> {
  try {
    await db.reminderLog.create({
      data: {
        assignmentId,
        userId,
        window,
      },
    });
    return true;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return false;
    }
    throw error;
  }
}

function resolveDeadlineWindow(
  dueAt: Date,
  now: Date
): ReminderWindow | null {
  const remainingMs = dueAt.getTime() - now.getTime();
  if (remainingMs <= 0) return null;
  if (remainingMs <= 2 * HOUR_MS) return ReminderWindow.H2;
  if (remainingMs <= 24 * HOUR_MS) return ReminderWindow.H24;
  if (remainingMs <= 48 * HOUR_MS) return ReminderWindow.H48;
  return null;
}

function windowLabel(window: ReminderWindow): string {
  switch (window) {
    case ReminderWindow.H48:
      return "in 48 hours";
    case ReminderWindow.H24:
      return "in 24 hours";
    case ReminderWindow.H2:
      return "in 2 hours";
    case ReminderWindow.FACULTY_SUMMARY:
      return "cutoff passed";
  }
}

export async function runDueReminders(
  now: Date = new Date()
): Promise<ReminderRunSummary> {
  const assignments = await db.assignment.findMany({
    where: {
      status: AssignmentStatus.PUBLISHED,
      dueAt: {
        gte: new Date(now.getTime() - 14 * 24 * HOUR_MS),
        lte: new Date(now.getTime() + 48 * HOUR_MS),
      },
    },
    include: {
      course: {
        include: {
          faculty: { select: { id: true, name: true, email: true, isActive: true } },
          enrollments: {
            where: { student: { isActive: true } },
            include: {
              student: {
                select: { id: true, name: true, email: true, rollNumber: true },
              },
            },
          },
        },
      },
      submissions: { select: { studentId: true } },
    },
  });

  let notificationsCreated = 0;

  for (const assignment of assignments) {
    const submittedIds = new Set(assignment.submissions.map((s) => s.studentId));
    const cutoff = assignment.lateUntil ?? assignment.dueAt;

    // 1. Pre-deadline student reminders (48h / 24h / 2h)
    const activeWindow = resolveDeadlineWindow(assignment.dueAt, now);
    if (activeWindow) {
      const pendingStudents = assignment.course.enrollments
        .map((e) => e.student)
        .filter((s) => !submittedIds.has(s.id));

      for (const student of pendingStudents) {
        const claimed = await tryClaimReminderLog(
          assignment.id,
          student.id,
          activeWindow
        );
        if (!claimed) continue;

        const dueStr = formatIST(assignment.dueAt);
        notificationsCreated += await createNotificationAndEmail({
          recipients: [student],
          type: "REMINDER",
          title: `Due ${windowLabel(activeWindow)}: ${assignment.title}`,
          body: `${assignment.course.code} — Due ${dueStr}.`,
          link: `/student/assignments/${assignment.id}`,
          emailSubject: `Reminder: ${assignment.title} due ${windowLabel(activeWindow)}`,
          emailHeading: `${assignment.course.code} — ${assignment.title}`,
          emailLines: [
            `Your submission is due ${windowLabel(activeWindow)} (${dueStr}).`,
          ],
          ctaLabel: "Submit assignment",
        });
      }
    }

    // 2. Post-cutoff faculty summary
    if (
      now.getTime() > cutoff.getTime() &&
      assignment.course.faculty.isActive
    ) {
      const faculty = assignment.course.faculty;
      const claimed = await tryClaimReminderLog(
        assignment.id,
        faculty.id,
        ReminderWindow.FACULTY_SUMMARY
      );
      if (claimed) {
        const missingStudents = assignment.course.enrollments
          .map((e) => e.student)
          .filter((s) => !submittedIds.has(s.id));
        const submittedCount = submittedIds.size;
        const enrolledCount = assignment.course.enrollments.length;

        const missingListText =
          missingStudents.length > 0
            ? missingStudents
                .map((s) => `${s.rollNumber ?? ""} ${s.name}`.trim())
                .join(", ")
            : "None";

        notificationsCreated += await createNotificationAndEmail({
          recipients: [faculty],
          type: "DEADLINE_SUMMARY",
          title: `Submissions closed: ${assignment.title}`,
          body: `${assignment.course.code} — ${submittedCount} of ${enrolledCount} submitted. Missing (${missingStudents.length}): ${missingListText}.`,
          link: `/faculty/assignments/${assignment.id}`,
          emailSubject: `Deadline summary: ${assignment.title} (${assignment.course.code})`,
          emailHeading: `${assignment.course.code} — ${assignment.title}`,
          emailLines: [
            `The submission cutoff (${formatIST(cutoff)}) has passed.`,
            `Submitted: ${submittedCount} of ${enrolledCount}.`,
            `Missing (${missingStudents.length}): ${missingListText}`,
          ],
          ctaLabel: "Open grading",
        });
      }
    }
  }

  return {
    checkedAssignments: assignments.length,
    notificationsCreated,
  };
}
