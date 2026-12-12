import { z } from "zod";
import {
  ALLOWED_FILE_TYPES,
  ATTACHMENT_MAX_FILES,
  DEFAULT_ALLOWED_FILE_TYPES,
} from "@/lib/constants";

export const allowedFileTypeSchema = z.enum(ALLOWED_FILE_TYPES);

export const assignmentFormSchema = z.object({
  courseId: z.string().trim().min(1, "Select a course."),
  title: z
    .string()
    .trim()
    .min(1, "Enter an assignment title.")
    .max(150, "Title must be 150 characters or fewer."),
  instructions: z
    .string()
    .trim()
    .max(10000, "Instructions must be 10,000 characters or fewer."),
  maxMarks: z.coerce
    .number()
    .int("Max marks must be a whole number.")
    .min(1, "Max marks must be at least 1.")
    .max(1000, "Max marks must be 1000 or fewer."),
  dueAtIST: z.string().trim().min(1, "Enter a due date and time."),
  allowLate: z.boolean().default(false),
  lateUntilIST: z.string().trim().optional().default(""),
  allowedTypes: z
    .array(allowedFileTypeSchema)
    .min(1, "Select at least one allowed file type.")
    .default([...DEFAULT_ALLOWED_FILE_TYPES]),
  maxFileSizeMb: z.coerce
    .number()
    .int("Max file size must be a whole number.")
    .min(1, "Max file size must be at least 1 MB.")
    .max(50, "Max file size cannot exceed 50 MB.")
    .default(20),
  maxFiles: z.coerce
    .number()
    .int("Max files must be a whole number.")
    .min(1, "Allow at least 1 file.")
    .max(10, "Max files cannot exceed 10.")
    .default(5),
  tempAttachmentIds: z
    .array(z.string().trim().min(1))
    .max(ATTACHMENT_MAX_FILES, `You can attach up to ${ATTACHMENT_MAX_FILES} files.`)
    .optional()
    .default([]),
  keepAttachmentIds: z
    .array(z.string().trim().min(1))
    .max(ATTACHMENT_MAX_FILES, `You can attach up to ${ATTACHMENT_MAX_FILES} files.`)
    .optional()
    .default([]),
});

export type AssignmentFormInput = z.infer<typeof assignmentFormSchema>;

