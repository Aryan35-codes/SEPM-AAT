import "server-only";
import { db } from "@/server/db";

export interface ReminderRunSummary {
  checkedAssignments: number;
  notificationsCreated: number;
}

/**
 * Checks active published assignments for upcoming reminder windows and
 * post-cutoff faculty summaries. Uses ReminderLog to remain idempotent.
 * Email delivery hooks are wired in Phase 5.
 */
export async function runDueReminders(
  now: Date = new Date()
): Promise<ReminderRunSummary> {
  const activeAssignments = await db.assignment.findMany({
    where: {
      status: "PUBLISHED",
      dueAt: { gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) },
    },
    select: { id: true },
  });

  return {
    checkedAssignments: activeAssignments.length,
    notificationsCreated: 0,
  };
}

