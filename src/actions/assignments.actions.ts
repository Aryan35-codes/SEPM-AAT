"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth";
import {
  closeAssignment,
  createAssignment,
  deleteDraftAssignment,
  publishAssignment,
  updateAssignment,
} from "@/server/services/assignments.service";
import { assignmentFormSchema } from "@/lib/validation/assignments";

function parseAssignmentFormData(formData: FormData) {
  return assignmentFormSchema.safeParse({
    courseId: formData.get("courseId") ?? "",
    title: formData.get("title") ?? "",
    instructions: formData.get("instructions") ?? "",
    maxMarks: formData.get("maxMarks") ?? 0,
    dueAtIST: formData.get("dueAtIST") ?? "",
    allowLate: formData.get("allowLate") === "true",
    lateUntilIST: formData.get("lateUntilIST") ?? "",
    allowedTypes: formData.getAll("allowedTypes").map(String),
    maxFileSizeMb: formData.get("maxFileSizeMb") ?? 20,
    maxFiles: formData.get("maxFiles") ?? 5,
    tempAttachmentIds: formData
      .getAll("tempAttachmentIds")
      .map(String)
      .filter(Boolean),
    keepAttachmentIds: formData
      .getAll("keepAttachmentIds")
      .map(String)
      .filter(Boolean),
  });
}

export async function createAssignmentAction(
  formData: FormData
): Promise<{ ok: true; assignmentId: string } | { ok: false; error: string }> {
  const actor = await requireActor(["FACULTY"]);
  const parsed = parseAssignmentFormData(formData);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the assignment fields.",
    };
  }

  const intent = formData.get("intent") === "publish";
  const res = await createAssignment(actor, parsed.data, intent);
  if (!res.ok) return res;

  revalidatePath("/faculty");
  revalidatePath(`/faculty/courses/${parsed.data.courseId}`);
  if (intent) {
    revalidatePath("/student");
  }
  return res;
}

export async function updateAssignmentAction(
  assignmentId: string,
  formData: FormData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requireActor(["FACULTY"]);
  const parsed = parseAssignmentFormData(formData);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the assignment fields.",
    };
  }

  const res = await updateAssignment(actor, assignmentId, parsed.data);
  if (!res.ok) return res;

  revalidatePath("/faculty");
  revalidatePath(`/faculty/courses/${parsed.data.courseId}`);
  revalidatePath(`/faculty/assignments/${assignmentId}`);
  revalidatePath(`/student`);
  revalidatePath(`/student/assignments/${assignmentId}`);
  return res;
}

export async function publishAssignmentAction(
  assignmentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requireActor(["FACULTY"]);
  const res = await publishAssignment(actor, assignmentId);
  if (!res.ok) return res;

  revalidatePath("/faculty");
  revalidatePath(`/faculty/assignments/${assignmentId}`);
  revalidatePath("/student");
  return res;
}

export async function closeAssignmentAction(
  assignmentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requireActor(["FACULTY"]);
  const res = await closeAssignment(actor, assignmentId);
  if (!res.ok) return res;

  revalidatePath("/faculty");
  revalidatePath(`/faculty/assignments/${assignmentId}`);
  revalidatePath("/student");
  revalidatePath(`/student/assignments/${assignmentId}`);
  return res;
}

export async function deleteDraftAssignmentAction(
  assignmentId: string
): Promise<{ ok: true; courseId: string } | { ok: false; error: string }> {
  const actor = await requireActor(["FACULTY"]);
  const res = await deleteDraftAssignment(actor, assignmentId);
  if (!res.ok) return res;

  revalidatePath("/faculty");
  revalidatePath(`/faculty/courses/${res.courseId}`);
  return res;
}

