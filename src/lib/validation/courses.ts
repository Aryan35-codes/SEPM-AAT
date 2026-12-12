import { z } from "zod";

export const createCourseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Course code must be at least 2 characters.")
    .max(20, "Course code must be 20 characters or fewer.")
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "Course code can only contain letters, numbers, hyphens, and underscores."
    )
    .transform((v) => v.toUpperCase()),
  name: z
    .string()
    .trim()
    .min(2, "Course name must be at least 2 characters.")
    .max(120, "Course name must be 120 characters or fewer."),
  term: z
    .string()
    .trim()
    .min(2, "Term must be at least 2 characters.")
    .max(60, "Term must be 60 characters or fewer."),
  facultyId: z.string().trim().min(1, "Select a faculty member."),
});

export const updateCourseSchema = z.object({
  courseId: z.string().trim().min(1, "Course ID is required."),
  name: z
    .string()
    .trim()
    .min(2, "Course name must be at least 2 characters.")
    .max(120, "Course name must be 120 characters or fewer."),
  term: z
    .string()
    .trim()
    .min(2, "Term must be at least 2 characters.")
    .max(60, "Term must be 60 characters or fewer."),
  facultyId: z.string().trim().min(1, "Select a faculty member."),
});

export type CreateCourseInput = z.infer<typeof createCourseSchema>;
export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;

