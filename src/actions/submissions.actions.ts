"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth";
import { submitAssignment } from "@/server/services/submissions.service";
import { z } from "zod";

const submitSchema = z.object({
  assignmentId: z.string().trim().min(1),
  tempFileIds: z.array(z.string().trim().min(1)).min(1, "Upload at least one file."),
});

export async function submitAssignmentAction(input: {
  assignmentId: string;
  tempFileIds: string[];
}): Promise<
  | {
      ok: true;
      receiptCode: string;
      submittedAt: string;
      isLate: boolean;
      version: number;
      files: Array<{ id: string; originalName: string; sizeBytes: number }>;
    }
  | { ok: false; error: string }
> {
  const actor = await requireActor(["STUDENT"]);
  const parsed = submitSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Upload at least one file.",
    };
  }

  const res = await submitAssignment(actor, parsed.data);
  if (!res.ok) return res;

  revalidatePath("/student");
  revalidatePath(`/student/assignments/${parsed.data.assignmentId}`);
  revalidatePath(`/faculty/assignments/${parsed.data.assignmentId}`);

  return {
    ok: true,
    receiptCode: res.receiptCode,
    submittedAt: res.submittedAt.toISOString(),
    isLate: res.isLate,
    version: res.version,
    files: res.files,
  };
}

