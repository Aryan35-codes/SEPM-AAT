import { z } from "zod";

export const addFacultySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(100, "Name must be 100 characters or fewer."),
  email: z
    .string()
    .trim()
    .email("Enter a valid email address.")
    .transform((v) => v.toLowerCase()),
});

export const addStudentSchema = z.object({
  courseId: z.string().trim().min(1, "Course is required."),
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(100, "Name must be 100 characters or fewer."),
  email: z
    .string()
    .trim()
    .email("Enter a valid email address.")
    .transform((v) => v.toLowerCase()),
  rollNumber: z
    .string()
    .trim()
    .min(2, "Roll number must be at least 2 characters.")
    .max(40, "Roll number must be 40 characters or fewer.")
    .transform((v) => v.toUpperCase()),
  reactivateIfDeactivated: z.boolean().optional().default(false),
});

export const importStudentRowSchema = z.object({
  rowNumber: z.number().int().positive(),
  name: z.string().trim(),
  email: z.string().trim().toLowerCase(),
  rollNumber: z.string().trim().toUpperCase(),
});

export type AddFacultyInput = z.infer<typeof addFacultySchema>;
export type AddStudentInput = z.infer<typeof addStudentSchema>;
export type ImportStudentRowInput = z.infer<typeof importStudentRowSchema>;

