"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth";
import { releaseGrades, saveGrade } from "@/server/services/grading.service";
import { saveGradeSchema } from "@/lib/validation/grading";

export async function saveGradeAction(input: {
  assignmentId: string;
  studentId: string;
  marks: number;
  feedback: string;
}): Promise<{ ok: true; gradedAt: string } | { ok: false; error: string }> {
  const actor = await requireActor(["FACULTY"]);
  const parsed = saveGradeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check marks and feedback.",
    };
  }

  const res = await saveGrade(actor, parsed.data);
  if (!res.ok) return res;

  revalidatePath(`/faculty/assignments/${parsed.data.assignmentId}`);
  revalidatePath(`/student/assignments/${parsed.data.assignmentId}`);
  return { ok: true, gradedAt: res.gradedAt.toISOString() };
}

export async function releaseGradesAction(
  assignmentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requireActor(["FACULTY"]);
  const res = await releaseGrades(actor, assignmentId);
  if (!res.ok) return res;

  revalidatePath(`/faculty/assignments/${assignmentId}`);
  revalidatePath(`/student/assignments/${assignmentId}`);
  revalidatePath("/student");
  return { ok: true };
}

