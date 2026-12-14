"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth";
import {
  markAllNotificationsAsRead,
  sendManualAssignmentReminder,
} from "@/server/services/notifications.service";

export async function markAllNotificationsReadAction(): Promise<{ ok: true }> {
  const actor = await requireActor();
  await markAllNotificationsAsRead(actor);
  revalidatePath("/notifications");
  revalidatePath("/admin");
  revalidatePath("/faculty");
  revalidatePath("/student");
  return { ok: true };
}

export async function sendManualReminderAction(
  assignmentId: string
): Promise<{ ok: true; sentCount: number } | { ok: false; error: string }> {
  const actor = await requireActor(["FACULTY"]);
  const res = await sendManualAssignmentReminder(actor, assignmentId);
  if (!res.ok) return res;
  revalidatePath(`/faculty/assignments/${assignmentId}`);
  return res;
}

