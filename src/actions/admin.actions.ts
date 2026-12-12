"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/server/auth";
import {
  addFaculty,
  deactivateFaculty,
  reactivateFaculty,
  resendFacultyInvite,
  setStudentActiveStatusByAdmin,
} from "@/server/services/users.service";
import { createCourse, updateCourse } from "@/server/services/courses.service";
import { addFacultySchema } from "@/lib/validation/people";
import { createCourseSchema, updateCourseSchema } from "@/lib/validation/courses";

export type ActionResult<T = void> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

export async function addFacultyAction(
  formData: FormData
): Promise<ActionResult<{ facultyId: string }>> {
  const actor = await requireActor(["ADMIN"]);
  const parsed = addFacultySchema.safeParse({
    name: formData.get("name") ?? "",
    email: formData.get("email") ?? "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the faculty details.",
    };
  }

  const res = await addFaculty(actor, parsed.data);
  if (!res.ok) return { ok: false, error: res.error };

  revalidatePath("/admin/faculty");
  revalidatePath("/admin/courses");
  revalidatePath("/admin");
  return { ok: true, data: { facultyId: res.facultyId } };
}

export async function resendFacultyInviteAction(
  facultyId: string
): Promise<ActionResult> {
  const actor = await requireActor(["ADMIN"]);
  const res = await resendFacultyInvite(actor, facultyId);
  if (!res.ok) return { ok: false, error: res.error };
  revalidatePath("/admin/faculty");
  return { ok: true };
}

export async function deactivateFacultyAction(
  facultyId: string
): Promise<ActionResult> {
  const actor = await requireActor(["ADMIN"]);
  const res = await deactivateFaculty(actor, facultyId);
  if (!res.ok) return { ok: false, error: res.error };
  revalidatePath("/admin/faculty");
  revalidatePath("/admin/courses");
  revalidatePath("/admin");
  return { ok: true };
}

export async function reactivateFacultyAction(
  facultyId: string
): Promise<ActionResult> {
  const actor = await requireActor(["ADMIN"]);
  const res = await reactivateFaculty(actor, facultyId);
  if (!res.ok) return { ok: false, error: res.error };
  revalidatePath("/admin/faculty");
  revalidatePath("/admin/courses");
  revalidatePath("/admin");
  return { ok: true };
}

export async function setStudentActiveStatusAction(
  studentId: string,
  isActive: boolean
): Promise<ActionResult> {
  const actor = await requireActor(["ADMIN"]);
  const res = await setStudentActiveStatusByAdmin(actor, studentId, isActive);
  if (!res.ok) return { ok: false, error: res.error };
  revalidatePath("/admin");
  return { ok: true };
}

export async function createCourseAction(
  formData: FormData
): Promise<ActionResult<{ courseId: string }>> {
  const actor = await requireActor(["ADMIN"]);
  const parsed = createCourseSchema.safeParse({
    code: formData.get("code") ?? "",
    name: formData.get("name") ?? "",
    term: formData.get("term") ?? "",
    facultyId: formData.get("facultyId") ?? "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the course details.",
    };
  }

  const res = await createCourse(actor, parsed.data);
  if (!res.ok) return { ok: false, error: res.error };

  revalidatePath("/admin/courses");
  revalidatePath("/admin/faculty");
  revalidatePath("/admin");
  return { ok: true, data: { courseId: res.courseId } };
}

export async function updateCourseAction(
  formData: FormData
): Promise<ActionResult> {
  const actor = await requireActor(["ADMIN"]);
  const parsed = updateCourseSchema.safeParse({
    courseId: formData.get("courseId") ?? "",
    name: formData.get("name") ?? "",
    term: formData.get("term") ?? "",
    facultyId: formData.get("facultyId") ?? "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the course details.",
    };
  }

  const res = await updateCourse(actor, parsed.data);
  if (!res.ok) return { ok: false, error: res.error };

  revalidatePath("/admin/courses");
  revalidatePath("/admin/faculty");
  revalidatePath("/admin");
  return { ok: true };
}

