"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth";
import {
  addStudentToCourse,
  commitStudentImport,
  previewStudentImport,
  removeStudentFromCourse,
  type ImportPreviewRow,
} from "@/server/services/users.service";
import { parseStudentSpreadsheet } from "@/server/services/spreadsheet-import";
import {
  addStudentSchema,
  importStudentRowSchema,
  type ImportStudentRowInput,
} from "@/lib/validation/people";
import { z } from "zod";

export type AddStudentActionResult =
  | { ok: true; mode: "created" | "enrolled" | "reactivated" }
  | { ok: false; error: string; needsReactivation?: boolean };

export async function addStudentAction(
  formData: FormData
): Promise<AddStudentActionResult> {
  const actor = await requireActor(["FACULTY"]);
  const parsed = addStudentSchema.safeParse({
    courseId: formData.get("courseId") ?? "",
    name: formData.get("name") ?? "",
    email: formData.get("email") ?? "",
    rollNumber: formData.get("rollNumber") ?? "",
    reactivateIfDeactivated: formData.get("reactivateIfDeactivated") === "true",
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the student details.",
    };
  }

  const res = await addStudentToCourse(actor, parsed.data);
  if (!res.ok) {
    return {
      ok: false,
      error: res.error,
      needsReactivation: res.needsReactivation,
    };
  }

  revalidatePath(`/faculty/courses/${parsed.data.courseId}/students`);
  revalidatePath("/faculty");
  return { ok: true, mode: res.mode };
}

export async function removeStudentFromCourseAction(
  courseId: string,
  studentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await requireActor(["FACULTY"]);
  const res = await removeStudentFromCourse(actor, courseId, studentId);
  if (!res.ok) return res;

  revalidatePath(`/faculty/courses/${courseId}/students`);
  revalidatePath("/faculty");
  return { ok: true };
}

export async function previewStudentImportAction(
  courseId: string,
  formData: FormData
): Promise<
  | {
      ok: true;
      rows: ImportStudentRowInput[];
      preview: ImportPreviewRow[];
      counts: { add: number; enrollExisting: number; skip: number };
    }
  | { ok: false; error: string }
> {
  const actor = await requireActor(["FACULTY"]);
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Select a .csv or .xlsx file to import." };
  }

  try {
    const buffer = await file.arrayBuffer();
    const parsedRows = await parseStudentSpreadsheet({
      fileName: file.name,
      sizeBytes: file.size,
      buffer,
    });

    const result = await previewStudentImport(actor, courseId, parsedRows);
    return {
      ok: true,
      rows: parsedRows,
      preview: result.preview,
      counts: result.counts,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not read this spreadsheet.",
    };
  }
}

export async function commitStudentImportAction(
  courseId: string,
  rawRows: ImportStudentRowInput[]
): Promise<
  | {
      ok: true;
      addedCount: number;
      enrolledExistingCount: number;
      skippedCount: number;
      skippedRows: ImportPreviewRow[];
    }
  | { ok: false; error: string }
> {
  const actor = await requireActor(["FACULTY"]);
  const parsed = z.array(importStudentRowSchema).max(500).safeParse(rawRows);
  if (!parsed.success) {
    return { ok: false, error: "Invalid import rows payload." };
  }

  const summary = await commitStudentImport(actor, courseId, parsed.data);
  revalidatePath(`/faculty/courses/${courseId}/students`);
  revalidatePath("/faculty");
  return { ok: true, ...summary };
}

