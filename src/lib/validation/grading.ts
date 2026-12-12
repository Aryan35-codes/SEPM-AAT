import { z } from "zod";

export const saveGradeSchema = z.object({
  assignmentId: z.string().trim().min(1),
  studentId: z.string().trim().min(1),
  marks: z.coerce
    .number()
    .int("Marks must be a whole number.")
    .min(0, "Marks cannot be negative."),
  feedback: z
    .string()
    .trim()
    .max(5000, "Feedback must be 5,000 characters or fewer.")
    .optional()
    .default(""),
});

export type SaveGradeInput = z.infer<typeof saveGradeSchema>;

