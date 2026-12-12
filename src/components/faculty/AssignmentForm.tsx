"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createAssignmentAction,
  updateAssignmentAction,
} from "@/actions/assignments.actions";
import {
  Button,
  DateTimeInput,
  FileDropzone,
  Input,
  Select,
  Textarea,
  useToast,
  type UploadFileEntry,
} from "@/components/ui";
import {
  ALLOWED_FILE_TYPES,
  ATTACHMENT_MAX_FILES,
  ATTACHMENT_MAX_FILE_SIZE_MB,
  DEFAULT_ALLOWED_FILE_TYPES,
  FILE_TYPE_SPECS,
  type AllowedFileType,
} from "@/lib/constants";
import { extractFileExtension, normalizeAllowedFileType } from "@/lib/file-validation";
import { formatBytes } from "@/lib/utils";
import { uploadFileWithProgress } from "@/lib/xhr-upload";

export interface AssignmentFormCourseOption {
  id: string;
  code: string;
  name: string;
  term: string;
}

export interface AssignmentFormInitialValues {
  assignmentId: string;
  courseId: string;
  title: string;
  instructions: string;
  maxMarks: number;
  dueAtIST: string;
  allowLate: boolean;
  lateUntilIST: string;
  allowedTypes: AllowedFileType[];
  maxFileSizeMb: number;
  maxFiles: number;
  status: "DRAFT" | "PUBLISHED" | "CLOSED";
  hasSubmissions: boolean;
  hasGradedSubmissions: boolean;
  existingAttachments: Array<{
    id: string;
    originalName: string;
    sizeBytes: number;
  }>;
}

export function AssignmentForm({
  courses,
  defaultCourseId,
  initial,
  onSuccessEdit,
}: {
  courses: AssignmentFormCourseOption[];
  defaultCourseId?: string;
  initial?: AssignmentFormInitialValues;
  onSuccessEdit?: () => void;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [courseId, setCourseId] = useState(
    initial?.courseId ?? defaultCourseId ?? courses[0]?.id ?? ""
  );
  const [allowLate, setAllowLate] = useState(initial?.allowLate ?? false);
  const [allowedTypes, setAllowedTypes] = useState<AllowedFileType[]>(
    initial?.allowedTypes ?? [...DEFAULT_ALLOWED_FILE_TYPES]
  );
  const [keptAttachments, setKeptAttachments] = useState(
    initial?.existingAttachments ?? []
  );
  const [uploads, setUploads] = useState<
    Array<UploadFileEntry & { tempFileId?: string }>
  >([]);

  const isEditing = Boolean(initial);
  const isPublishedWithSubmissions = Boolean(
    initial?.status === "PUBLISHED" && initial.hasSubmissions
  );
  const isPublishedWithGrades = Boolean(
    initial?.status === "PUBLISHED" && initial.hasGradedSubmissions
  );

  const toggleAllowedType = (type: AllowedFileType) => {
    if (
      isPublishedWithSubmissions &&
      initial?.allowedTypes.includes(type) &&
      allowedTypes.includes(type)
    ) {
      return; // Cannot tighten allowed types once submissions exist
    }
    setAllowedTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  };

  const runUpload = (entryId: string, file: File, totalQueued: number) => {
    setUploads((prev) =>
      prev.map((u) =>
        u.id === entryId
          ? { ...u, status: "uploading", progress: 0, error: undefined }
          : u
      )
    );

    uploadFileWithProgress({
      file,
      scope: "attachment",
      courseId,
      queuedCount: totalQueued,
      onProgress(pct) {
        setUploads((prev) =>
          prev.map((u) => (u.id === entryId ? { ...u, progress: pct } : u))
        );
      },
    })
      .then((res) => {
        setUploads((prev) =>
          prev.map((u) =>
            u.id === entryId
              ? { ...u, status: "uploaded", progress: 100, tempFileId: res.fileId }
              : u
          )
        );
      })
      .catch((err) => {
        setUploads((prev) =>
          prev.map((u) =>
            u.id === entryId
              ? {
                  ...u,
                  status: "error",
                  error: err instanceof Error ? err.message : "Upload failed.",
                }
              : u
          )
        );
      });
  };

  const handleAddFiles = (files: File[]) => {
    setError(null);
    const currentTotal = keptAttachments.length + uploads.length;
    const slots = Math.max(0, ATTACHMENT_MAX_FILES - currentTotal);
    if (slots === 0) {
      setError(`You can attach at most ${ATTACHMENT_MAX_FILES} files.`);
      return;
    }

    const accepted = files.slice(0, slots);
    if (files.length > slots) {
      setError(`Only the first ${slots} file(s) were added (max ${ATTACHMENT_MAX_FILES}).`);
    }

    const nextEntries = accepted.map((file) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const ext = extractFileExtension(file.name);
      const norm = normalizeAllowedFileType(ext);
      if (!norm) {
        return {
          id,
          file,
          progress: 0,
          status: "error" as const,
          error: `File type ".${ext || "unknown"}" is not supported.`,
        };
      }
      if (file.size > ATTACHMENT_MAX_FILE_SIZE_MB * 1024 * 1024) {
        return {
          id,
          file,
          progress: 0,
          status: "error" as const,
          error: `This file exceeds the ${ATTACHMENT_MAX_FILE_SIZE_MB} MB limit.`,
        };
      }
      return {
        id,
        file,
        progress: 0,
        status: "pending" as const,
      };
    });

    const newTotal = currentTotal + nextEntries.length;
    setUploads((prev) => [...prev, ...nextEntries]);

    for (const entry of nextEntries) {
      if (entry.status === "pending") {
        runUpload(entry.id, entry.file, newTotal);
      }
    }
  };

  const handleSubmit = (
    e: React.FormEvent<HTMLFormElement>,
    intent: "draft" | "publish" | "save"
  ) => {
    e.preventDefault();
    setError(null);

    if (uploads.some((u) => u.status === "uploading")) {
      setError("Wait for attachment uploads to finish before saving.");
      return;
    }
    if (uploads.some((u) => u.status === "error")) {
      setError("Remove or retry failed attachment uploads first.");
      return;
    }

    const formData = new FormData(e.currentTarget);
    formData.set("courseId", courseId);
    formData.set("allowLate", allowLate ? "true" : "false");
    formData.set("intent", intent);

    formData.delete("allowedTypes");
    for (const t of allowedTypes) {
      formData.append("allowedTypes", t);
    }

    formData.delete("keepAttachmentIds");
    for (const att of keptAttachments) {
      formData.append("keepAttachmentIds", att.id);
    }

    formData.delete("tempAttachmentIds");
    for (const u of uploads) {
      if (u.status === "uploaded" && u.tempFileId) {
        formData.append("tempAttachmentIds", u.tempFileId);
      }
    }

    startTransition(async () => {
      if (initial) {
        const res = await updateAssignmentAction(initial.assignmentId, formData);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        pushToast("Assignment updated");
        onSuccessEdit?.();
        router.refresh();
      } else {
        const res = await createAssignmentAction(formData);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        pushToast(
          intent === "publish" ? "Assignment published" : "Draft saved"
        );
        router.push(`/faculty/assignments/${res.assignmentId}`);
      }
    });
  };

  return (
    <form
      onSubmit={(e) => handleSubmit(e, isEditing ? "save" : "draft")}
      className="flex flex-col gap-6 max-w-[760px]"
    >
      <div className="bg-[var(--sheet)] border border-[var(--rule)] p-6 flex flex-col gap-5">
        {!isEditing ? (
          <Select
            name="courseId"
            label="Course"
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            options={courses.map((c) => ({
              value: c.id,
              label: `${c.code} — ${c.name} (${c.term})`,
            }))}
            required
          />
        ) : null}

        <Input
          name="title"
          label="Title"
          defaultValue={initial?.title ?? ""}
          maxLength={150}
          placeholder="ER & Class Diagram Modeling"
          required
        />

        <Textarea
          name="instructions"
          label="Instructions"
          defaultValue={initial?.instructions ?? ""}
          maxLength={10000}
          placeholder="Plain text instructions for students..."
        />

        <div className="grid grid-cols-2 gap-4">
          <Input
            name="maxMarks"
            type="number"
            label="Max marks"
            min={1}
            max={1000}
            defaultValue={initial?.maxMarks ?? 20}
            disabled={isPublishedWithGrades}
            hint={
              isPublishedWithGrades
                ? "Locked once a submission is graded."
                : "Whole number from 1 to 1000."
            }
            required
          />
          <DateTimeInput
            name="dueAtIST"
            label="Due date and time"
            defaultValue={initial?.dueAtIST ?? ""}
            required
          />
        </div>

        <div className="flex flex-col gap-3 pt-1">
          <span className="text-[14px] font-semibold text-[var(--ink)]">
            Late submissions
          </span>
          <div className="flex items-center gap-6">
            <label className="inline-flex items-center gap-2 text-[14px] text-[var(--ink)] cursor-pointer">
              <input
                type="radio"
                name="lateChoice"
                checked={!allowLate}
                onChange={() => setAllowLate(false)}
              />
              <span>Not allowed</span>
            </label>
            <label className="inline-flex items-center gap-2 text-[14px] text-[var(--ink)] cursor-pointer">
              <input
                type="radio"
                name="lateChoice"
                checked={allowLate}
                onChange={() => setAllowLate(true)}
              />
              <span>Allowed until</span>
            </label>
          </div>
          {allowLate && (
            <div className="max-w-[340px]">
              <DateTimeInput
                name="lateUntilIST"
                label="Late cutoff"
                defaultValue={initial?.lateUntilIST ?? ""}
                required
              />
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <span className="text-[14px] font-semibold text-[var(--ink)]">
            Allowed file types
          </span>
          <div className="grid grid-cols-4 gap-3">
            {ALLOWED_FILE_TYPES.map((type) => {
              const checked = allowedTypes.includes(type);
              const locked = Boolean(
                isPublishedWithSubmissions &&
                  initial?.allowedTypes.includes(type)
              );
              return (
                <label
                  key={type}
                  className="inline-flex items-center gap-2 text-[14px] text-[var(--ink)] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={locked}
                    onChange={() => toggleAllowedType(type)}
                  />
                  <span>{FILE_TYPE_SPECS[type].label}</span>
                </label>
              );
            })}
          </div>
          {isPublishedWithSubmissions && (
            <p className="text-[13px] text-[var(--graphite)] m-0">
              Existing allowed types cannot be removed once submissions exist.
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Input
            name="maxFileSizeMb"
            type="number"
            label="Max file size (MB)"
            min={isPublishedWithSubmissions ? initial?.maxFileSizeMb ?? 1 : 1}
            max={50}
            defaultValue={initial?.maxFileSizeMb ?? 20}
            hint="1–50 MB per file."
            required
          />
          <Input
            name="maxFiles"
            type="number"
            label="Max files"
            min={isPublishedWithSubmissions ? initial?.maxFiles ?? 1 : 1}
            max={10}
            defaultValue={initial?.maxFiles ?? 5}
            hint="1–10 files per submission."
            required
          />
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <span className="text-[14px] font-semibold text-[var(--ink)]">
            Attachments for students
          </span>
          {keptAttachments.length > 0 && (
            <ul className="list-none m-0 p-0 border border-[var(--rule)] divide-y divide-[var(--rule)]">
              {keptAttachments.map((att) => (
                <li
                  key={att.id}
                  className="px-4 py-2.5 flex items-center justify-between text-[14px]"
                >
                  <span>
                    {att.originalName}{" "}
                    <span className="text-[var(--graphite)] tabular-nums">
                      ({formatBytes(att.sizeBytes)})
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setKeptAttachments((prev) =>
                        prev.filter((item) => item.id !== att.id)
                      )
                    }
                    className="text-[13px] text-[var(--redpen)] bg-transparent border-0 cursor-pointer"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}

          <FileDropzone
            entries={uploads}
            acceptExtensions={[...ALLOWED_FILE_TYPES]}
            maxFileSizeMb={ATTACHMENT_MAX_FILE_SIZE_MB}
            maxFiles={ATTACHMENT_MAX_FILES}
            onAddFiles={handleAddFiles}
            onRemoveFile={(id) =>
              setUploads((prev) => prev.filter((u) => u.id !== id))
            }
            onRetryFile={(id) => {
              const target = uploads.find((u) => u.id === id);
              if (target) {
                runUpload(
                  target.id,
                  target.file,
                  keptAttachments.length + uploads.length
                );
              }
            }}
          />
        </div>

        {error && (
          <p role="alert" className="text-[14px] text-[var(--redpen)] m-0">
            {error}
          </p>
        )}
      </div>

      <div className="flex items-center gap-3">
        {isEditing ? (
          <>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving..." : "Save changes"}
            </Button>
            {onSuccessEdit && (
              <Button
                type="button"
                variant="secondary"
                onClick={onSuccessEdit}
              >
                Cancel
              </Button>
            )}
          </>
        ) : (
          <>
            <Button type="submit" variant="secondary" disabled={pending}>
              {pending ? "Saving..." : "Save draft"}
            </Button>
            <Button
              type="button"
              disabled={pending}
              onClick={(e) => {
                const form = e.currentTarget.closest("form");
                if (form) {
                  handleSubmit(
                    {
                      preventDefault: () => {},
                      currentTarget: form,
                    } as React.FormEvent<HTMLFormElement>,
                    "publish"
                  );
                }
              }}
            >
              {pending ? "Publishing..." : "Publish assignment"}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

