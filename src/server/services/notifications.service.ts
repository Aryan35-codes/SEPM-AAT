import "server-only";
import { db } from "@/server/db";
import { recordAuditLog } from "@/server/audit";
import {
  canManageAssignment,
  ForbiddenError,
  type Actor,
} from "@/server/permissions";
import { sendMail } from "@/server/email/mailer";
import { buildAlertEmail } from "@/server/email/templates/alerts";
import {
  DEFAULT_PAGE_SIZE,
  MANUAL_REMINDER_COOLDOWN_HOURS,
} from "@/lib/constants";
import { formatIST } from "@/lib/dates";

function getAppUrl(): string {
  return (process.env.APP_URL?.trim() || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
}

export async function createNotificationAndEmail(params: {
  recipients: Array<{ id: string; name: string; email: string }>;
  type: string;
  title: string;
  body: string;
  link: string;
  emailSubject: string;
  emailHeading: string;
  emailLines: string[];
  ctaLabel: string;
}): Promise<number> {
  if (params.recipients.length === 0) return 0;

  await db.notification.createMany({
    data: params.recipients.map((r) => ({
      userId: r.id,
      type: params.type,
      title: params.title,
      body: params.body,
      link: params.link,
    })),
  });

  const ctaUrl = `${getAppUrl()}${params.link}`;
  for (const recipient of params.recipients) {
    try {
      await sendMail(
        buildAlertEmail({
          to: recipient.email,
          recipientName: recipient.name,
          subject: params.emailSubject,
          heading: params.emailHeading,
          bodyLines: params.emailLines,
          ctaLabel: params.ctaLabel,
          ctaUrl,
        })
      );
    } catch (err) {
      console.error("[mailer] Failed to send notification email:", err);
    }
  }

  return params.recipients.length;
}

export async function notifyAssignmentPublished(
  assignmentId: string
): Promise<number> {
  const assignment = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      course: {
        include: {
          faculty: { select: { name: true } },
          enrollments: {
            where: { student: { isActive: true } },
            include: {
              student: { select: { id: true, name: true, email: true } },
            },
          },
        },
      },
    },
  });

  if (!assignment || assignment.status !== "PUBLISHED") return 0;

  const recipients = assignment.course.enrollments.map((e) => e.student);
  const dueStr = formatIST(assignment.dueAt);

  return createNotificationAndEmail({
    recipients,
    type: "ASSIGNMENT_PUBLISHED",
    title: `New assignment: ${assignment.title}`,
    body: `${assignment.course.code} — Due ${dueStr}.`,
    link: `/student/assignments/${assignment.id}`,
    emailSubject: `New assignment: ${assignment.title} (${assignment.course.code})`,
    emailHeading: `${assignment.course.code} — ${assignment.title}`,
    emailLines: [
      `${assignment.course.faculty.name} published a new assignment in ${assignment.course.name}.`,
      `Due date: ${dueStr}.`,
    ],
    ctaLabel: "Open assignment",
  });
}

export async function notifyAssignmentDeadlineChanged(
  assignmentId: string
): Promise<number> {
  const assignment = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      course: {
        include: {
          enrollments: {
            where: { student: { isActive: true } },
            include: {
              student: { select: { id: true, name: true, email: true } },
            },
          },
        },
      },
    },
  });

  if (!assignment || assignment.status !== "PUBLISHED") return 0;

  const recipients = assignment.course.enrollments.map((e) => e.student);
  const dueStr = formatIST(assignment.dueAt);
  const lateNote = assignment.lateUntil
    ? ` Late window until ${formatIST(assignment.lateUntil)}.`
    : "";

  return createNotificationAndEmail({
    recipients,
    type: "DEADLINE_CHANGED",
    title: `Deadline updated: ${assignment.title}`,
    body: `${assignment.course.code} — New due date: ${dueStr}.${lateNote}`,
    link: `/student/assignments/${assignment.id}`,
    emailSubject: `Deadline updated: ${assignment.title} (${assignment.course.code})`,
    emailHeading: `${assignment.course.code} — ${assignment.title}`,
    emailLines: [
      `The submission deadline has been updated.`,
      `New due date: ${dueStr}.${lateNote}`,
    ],
    ctaLabel: "View assignment",
  });
}

export async function notifyGradesReleased(
  assignmentId: string
): Promise<number> {
  const assignment = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      course: { select: { code: true, name: true } },
      submissions: {
        where: {
          marks: { not: null },
          student: { isActive: true },
        },
        include: {
          student: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });

  if (!assignment || !assignment.gradesReleasedAt) return 0;

  const recipients = assignment.submissions.map((s) => s.student);
  return createNotificationAndEmail({
    recipients,
    type: "GRADES_RELEASED",
    title: `Grades released: ${assignment.title}`,
    body: `Your marks and feedback for ${assignment.course.code} are now available.`,
    link: `/student/assignments/${assignment.id}`,
    emailSubject: `Grades released: ${assignment.title} (${assignment.course.code})`,
    emailHeading: `${assignment.course.code} — ${assignment.title}`,
    emailLines: [
      `Grades have been released for ${assignment.title} in ${assignment.course.name}.`,
      `Open the assignment to view your marks and feedback.`,
    ],
    ctaLabel: "View grade",
  });
}

export async function getManualReminderCooldown(
  assignmentId: string,
  now: Date = new Date()
): Promise<{ canSend: boolean; nextAvailableAt: Date | null }> {
  const last = await db.auditLog.findFirst({
    where: {
      entity: "Assignment",
      entityId: assignmentId,
      action: "MANUAL_REMINDER_SENT",
    },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (!last) {
    return { canSend: true, nextAvailableAt: null };
  }

  const nextAt = new Date(
    last.createdAt.getTime() + MANUAL_REMINDER_COOLDOWN_HOURS * 60 * 60 * 1000
  );
  if (now.getTime() < nextAt.getTime()) {
    return { canSend: false, nextAvailableAt: nextAt };
  }
  return { canSend: true, nextAvailableAt: null };
}

export async function sendManualAssignmentReminder(
  actor: Actor,
  assignmentId: string,
  now: Date = new Date()
): Promise<{ ok: true; sentCount: number } | { ok: false; error: string }> {
  const assignment = await db.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      course: {
        include: {
          enrollments: {
            where: { student: { isActive: true } },
            include: {
              student: { select: { id: true, name: true, email: true } },
            },
          },
        },
      },
      submissions: { select: { studentId: true } },
    },
  });

  if (!assignment || !canManageAssignment(actor, assignment.course)) {
    throw new ForbiddenError("You do not have access to this assignment.");
  }

  const cutoff = assignment.lateUntil ?? assignment.dueAt;
  if (
    assignment.status !== "PUBLISHED" ||
    now.getTime() > cutoff.getTime()
  ) {
    return {
      ok: false,
      error: "Reminders can only be sent while the assignment is open.",
    };
  }

  const cooldown = await getManualReminderCooldown(assignment.id, now);
  if (!cooldown.canSend && cooldown.nextAvailableAt) {
    return {
      ok: false,
      error: `You can send another reminder after ${formatIST(cooldown.nextAvailableAt)}.`,
    };
  }

  const submittedIds = new Set(assignment.submissions.map((s) => s.studentId));
  const pendingStudents = assignment.course.enrollments
    .map((e) => e.student)
    .filter((s) => !submittedIds.has(s.id));

  if (pendingStudents.length === 0) {
    return {
      ok: false,
      error: "All enrolled students have already submitted.",
    };
  }

  const dueStr = formatIST(assignment.dueAt);
  const sentCount = await createNotificationAndEmail({
    recipients: pendingStudents,
    type: "REMINDER",
    title: `Reminder: ${assignment.title}`,
    body: `${assignment.course.code} — Due ${dueStr}.`,
    link: `/student/assignments/${assignment.id}`,
    emailSubject: `Reminder: ${assignment.title} (${assignment.course.code})`,
    emailHeading: `${assignment.course.code} — ${assignment.title}`,
    emailLines: [
      `This is a reminder from ${actor.name} that your submission for ${assignment.title} is still pending.`,
      `Due date: ${dueStr}.`,
    ],
    ctaLabel: "Submit assignment",
  });

  await recordAuditLog({
    actorId: actor.id,
    action: "MANUAL_REMINDER_SENT",
    entity: "Assignment",
    entityId: assignment.id,
    meta: { count: sentCount },
  });

  return { ok: true, sentCount };
}

export async function listNotificationsForUser(
  actor: Actor,
  params: { page?: number; pageSize?: number } = {}
) {
  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE;
  const page = Math.max(1, params.page ?? 1);

  const [totalCount, unreadCount, items] = await Promise.all([
    db.notification.count({ where: { userId: actor.id } }),
    db.notification.count({ where: { userId: actor.id, readAt: null } }),
    db.notification.findMany({
      where: { userId: actor.id },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return { totalCount, unreadCount, items, page, pageSize };
}

export async function markAllNotificationsAsRead(actor: Actor): Promise<number> {
  const res = await db.notification.updateMany({
    where: { userId: actor.id, readAt: null },
    data: { readAt: new Date() },
  });
  return res.count;
}

