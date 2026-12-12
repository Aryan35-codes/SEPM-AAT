"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitAssignmentAction } from "@/actions/submissions.actions";
import {
  Button,
  FileDropzone,
  StatusMarker,
  useToast,
  type StatusKind,
  type UploadFileEntry,
} from "@/components/ui";
import { formatIST } from "@/lib/dates";
import {
  extractFileExtension,
  formatAllowedTypesRequirement,
  normalizeAllowedFileType,
} from "@/lib/file-validation";
import { formatBytes, type DerivedSubmissionState } from "@/lib/utils";
import { uploadFileWithProgress } from "@/lib/xhr-upload";
import type { AllowedFileType } from "@/lib/constants";

export interface StudentAssignmentDetailView {
  assignment: {
    id: string;
    courseCode: string;
    courseName: string;
    facultyName: string;
    title: string;
    instructions: string;
    maxMarks: number;
    dueAt: string;
    lateUntil: string | null;
    cutoff: string;
    allowedTypes: AllowedFileType[];
    maxFileSizeMb: number;
    maxFiles: number;
    status: "DRAFT" | "PUBLISHED" | "CLOSED";
    gradesReleasedAt: string | null;
    attachments: Array<{ id: string; originalName: string; sizeBytes: number }>;
  };
  canSubmit: boolean;
  derivedState: DerivedSubmissionState;
  submission: {
    id: string;
    submittedAt: string;
    isLate: boolean;
    version: number;
    receiptCode: string;
    marks: number | null;
    feedback: string | null;
    gradedAt: string | null;
    files: Array<{ id: string; originalName: string; sizeBytes: number }>;
  } | null;
  history: Array<{
    id: string;
    action: string;
    createdAt: string;
    meta: Record<string, unknown> | null;
  }>;
}

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return "Closed";
  const totalSec = Math.floor(msRemaining / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m remaining`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s remaining`;
  }
  return `${minutes}m ${seconds}s remaining`;
}

export function StudentAssignmentSubmitClient({
  data,
  initialServerNowIso,
}: {
  data: StudentAssignmentDetailView;
  initialServerNowIso: string;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [pending, startTransition] = useTransition();

  const { assignment, submission, history } = data;
  const dueAtMs = new Date(assignment.dueAt).getTime();
  const cutoffMs = new Date(assignment.cutoff).getTime();
  const [nowMs, setNowMs] = useState(() =>
    new Date(initialServerNowIso).getTime()
  );

  useEffect(() => {
    const startClient = Date.now();
    const startServer = new Date(initialServerNowIso).getTime();
    const interval = window.setInterval(() => {
      setNowMs(startServer + (Date.now() - startClient));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [initialServerNowIso]);

  const [entries, setEntries] = useState<
    Array<UploadFileEntry & { tempFileId?: string }>
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [confirmLateReplace, setConfirmLateReplace] = useState(false);

  const isClosed =
    assignment.status !== "PUBLISHED" || nowMs > cutoffMs || !data.canSubmit;
  const msToCutoff = cutoffMs - nowMs;
  const msToDue = dueAtMs - nowMs;
  const isInLateWindow = nowMs > dueAtMs && nowMs <= cutoffMs;
  const isUnder24h = msToCutoff > 0 && msToCutoff < 24 * 60 * 60 * 1000;

  const willTurnOnTimeIntoLate = Boolean(
    submission && !submission.isLate && isInLateWindow
  );

  const runUpload = (entryId: string, file: File, queuedCount: number) => {
    setEntries((prev) =>
      prev.map((u) =>
        u.id === entryId
          ? { ...u, status: "uploading", progress: 0, error: undefined }
          : u
      )
    );

    uploadFileWithProgress({
      file,
      scope: "submission",
      assignmentId: assignment.id,
      queuedCount,
      onProgress(pct) {
        setEntries((prev) =>
          prev.map((u) => (u.id === entryId ? { ...u, progress: pct } : u))
        );
      },
    })
      .then((res) => {
        setEntries((prev) =>
          prev.map((u) =>
            u.id === entryId
              ? { ...u, status: "uploaded", progress: 100, tempFileId: res.fileId }
              : u
          )
        );
      })
      .catch((err) => {
        setEntries((prev) =>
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
    if (isClosed) return;

    const slots = Math.max(0, assignment.maxFiles - entries.length);
    if (slots === 0) {
      setError(`You can upload at most ${assignment.maxFiles} files.`);
      return;
    }

    const accepted = files.slice(0, slots);
    if (files.length > slots) {
      setError(`Only the first ${slots} file(s) were added (max ${assignment.maxFiles}).`);
    }

    const nextEntries = accepted.map((file) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const ext = extractFileExtension(file.name);
      const norm = normalizeAllowedFileType(ext);

      if (!norm || !assignment.allowedTypes.includes(norm)) {
        return {
          id,
          file,
          progress: 0,
          status: "error" as const,
          error: `File type ".${ext || "unknown"}" is not allowed. Allowed: ${assignment.allowedTypes.map((t) => t.toUpperCase()).join(", ")}.`,
        };
      }
      if (file.size > assignment.maxFileSizeMb * 1024 * 1024) {
        return {
          id,
          file,
          progress: 0,
          status: "error" as const,
          error: `This file is ${formatBytes(file.size)}. The limit for this assignment is ${assignment.maxFileSizeMb} MB.`,
        };
      }
      return {
        id,
        file,
        progress: 0,
        status: "pending" as const,
      };
    });

    const newTotal = entries.length + nextEntries.length;
    setEntries((prev) => [...prev, ...nextEntries]);

    for (const entry of nextEntries) {
      if (entry.status === "pending") {
        runUpload(entry.id, entry.file, newTotal);
      }
    }
  };

  const uploadedTempIds = entries
    .filter((e) => e.status === "uploaded" && e.tempFileId)
    .map((e) => e.tempFileId as string);

  const hasUploading = entries.some((e) => e.status === "uploading");
  const hasUploadErrors = entries.some((e) => e.status === "error");

  const handleSubmit = () => {
    setError(null);
    if (isClosed) {
      setError(
        `Submissions for this assignment closed at ${formatIST(assignment.cutoff)}. Contact your faculty if you need an extension.`
      );
      return;
    }
    if (hasUploading) {
      setError("Wait for all files to finish uploading before submitting.");
      return;
    }
    if (hasUploadErrors) {
      setError("Remove or retry failed files before submitting.");
      return;
    }
    if (uploadedTempIds.length === 0) {
      setError("Upload at least one file before submitting.");
      return;
    }
    if (willTurnOnTimeIntoLate && !confirmLateReplace) {
      setConfirmLateReplace(true);
      return;
    }

    startTransition(async () => {
      const res = await submitAssignmentAction({
        assignmentId: assignment.id,
        tempFileIds: uploadedTempIds,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setEntries([]);
      setConfirmLateReplace(false);
      pushToast("Assignment submitted");
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-6 max-w-[760px]">
      <div>
        <Link
          href="/student"
          className="text-[14px] text-[var(--graphite)] hover:text-[var(--ink)] no-underline hover:underline"
        >
          ← Assignments
        </Link>
        <div className="flex flex-wrap items-center gap-3 mt-2">
          <h1 className="text-[28px] font-bold text-[var(--ink)] m-0">
            {assignment.title}
          </h1>
          <StatusMarker status={data.derivedState as StatusKind} />
        </div>
        <p className="text-[15px] text-[var(--graphite)] mt-1 mb-0">
          {assignment.courseCode} — {assignment.courseName} ·{" "}
          {assignment.facultyName} · Max marks:{" "}
          <span className="tabular-nums">{assignment.maxMarks}</span>
        </p>
      </div>

      {/* Deadline & countdown */}
      <section className="bg-[var(--sheet)] border border-[var(--rule)] p-5 flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-[14px] font-semibold text-[var(--ink)] tabular-nums">
            Due: {formatIST(assignment.dueAt)}
          </span>
          {!isClosed ? (
            <span
              className={`text-[14px] font-semibold tabular-nums ${
                isUnder24h || isInLateWindow
                  ? "text-[var(--redpen)]"
                  : "text-[var(--ink)]"
              }`}
            >
              {isInLateWindow
                ? `Late window: ${formatCountdown(msToCutoff)}`
                : formatCountdown(msToDue > 0 ? msToDue : msToCutoff)}
            </span>
          ) : (
            <span className="text-[14px] font-semibold text-[var(--redpen)] tabular-nums">
              Closed {formatIST(assignment.cutoff)}
            </span>
          )}
        </div>
        {assignment.lateUntil && (
          <p className="text-[14px] text-[var(--graphite)] m-0 tabular-nums">
            Late submissions accepted until {formatIST(assignment.lateUntil)}
          </p>
        )}
        <p className="text-[14px] text-[var(--graphite)] m-0">
          Requirements:{" "}
          <span className="text-[var(--ink)]">
            {formatAllowedTypesRequirement({
              allowedTypes: assignment.allowedTypes,
              maxFiles: assignment.maxFiles,
              maxFileSizeMb: assignment.maxFileSizeMb,
            })}
          </span>
        </p>
      </section>

      {/* Instructions & faculty attachments */}
      {(assignment.instructions || assignment.attachments.length > 0) && (
        <section className="bg-[var(--sheet)] border border-[var(--rule)] p-5 flex flex-col gap-4">
          {assignment.instructions && (
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--ink)] m-0 mb-2">
                Instructions
              </h2>
              <p className="text-[15px] text-[var(--ink)] whitespace-pre-wrap m-0">
                {assignment.instructions}
              </p>
            </div>
          )}

          {assignment.attachments.length > 0 && (
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--ink)] m-0 mb-2">
                Attachments
              </h2>
              <ul className="list-none m-0 p-0 flex flex-wrap gap-3">
                {assignment.attachments.map((att) => (
                  <li key={att.id}>
                    <a
                      href={`/api/files/${att.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--rule)] rounded-[4px] text-[14px] text-[var(--ink)] no-underline hover:border-[var(--ink)]"
                    >
                      <span>{att.originalName}</span>
                      <span className="text-[var(--graphite)] tabular-nums">
                        ({formatBytes(att.sizeBytes)})
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Grades section (released vs unreleased / missing) */}
      {assignment.gradesReleasedAt ? (
        <section className="bg-[var(--sheet)] border border-[var(--rule)] p-5 flex flex-col gap-3">
          {submission && submission.marks !== null ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-[14px] text-[var(--graphite)] m-0">
                    Released grade
                  </p>
                  {submission.gradedAt && (
                    <p className="text-[13px] text-[var(--graphite)] mt-0.5 mb-0 tabular-nums">
                      Graded {formatIST(submission.gradedAt)}
                    </p>
                  )}
                </div>
                <div className="relative inline-flex items-center justify-center px-5 py-2">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 120 62"
                    className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
                  >
                    <path
                      d="M12 31 C 10 10, 46 4, 66 5 C 94 6, 114 16, 113 32 C 112 49, 86 58, 56 57 C 26 56, 8 46, 14 26"
                      fill="none"
                      stroke="var(--redpen)"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="font-redpen text-[28px] font-bold text-[var(--redpen)] tabular-nums leading-none">
                    {submission.marks}/{assignment.maxMarks}
                  </span>
                </div>
              </div>
              {submission.feedback && (
                <div className="border-t border-[var(--rule)] pt-3">
                  <p className="font-redpen text-[18px] font-bold text-[var(--redpen)] m-0 mb-1">
                    Feedback
                  </p>
                  <p className="text-[15px] text-[var(--ink)] whitespace-pre-wrap m-0">
                    {submission.feedback}
                  </p>
                </div>
              )}
            </>
          ) : !submission ? (
            <p className="text-[15px] font-semibold text-[var(--redpen)] m-0">
              Not submitted
            </p>
          ) : (
            <p className="text-[14px] text-[var(--graphite)] m-0">
              Submitted. Your submission is waiting to be graded.
            </p>
          )}
        </section>
      ) : submission ? (
        <section className="bg-[var(--sheet)] border border-[var(--rule)] px-5 py-4">
          <p className="text-[14px] text-[var(--graphite)] m-0">
            Submitted. Grades haven&apos;t been released yet.
          </p>
        </section>
      ) : isClosed ? (
        <section className="bg-[var(--sheet)] border border-[var(--rule)] px-5 py-4">
          <p className="text-[14px] font-semibold text-[var(--redpen)] m-0">
            Not submitted
          </p>
        </section>
      ) : null}

      {/* Current submission receipt slip */}
      {submission && (
        <section className="receipt-slip px-6 pt-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] pb-3">
            <div>
              <p className="text-[13px] text-[var(--graphite)] m-0">
                Submission receipt
              </p>
              <p className="text-[20px] font-bold text-[var(--ink)] tabular-nums m-0">
                {submission.receiptCode}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[14px] text-[var(--graphite)] tabular-nums">
                v{submission.version}
              </span>
              <StatusMarker
                status={submission.isLate ? "late" : "submitted"}
              />
            </div>
          </div>

          <p className="text-[14px] text-[var(--ink)] m-0 tabular-nums">
            Submitted at: {formatIST(submission.submittedAt)}
          </p>

          <div>
            <p className="text-[14px] font-semibold text-[var(--ink)] m-0 mb-1.5">
              Submitted files
            </p>
            <ul className="list-none m-0 p-0 divide-y divide-[var(--rule)] border border-[var(--rule)]">
              {submission.files.map((f) => (
                <li
                  key={f.id}
                  className="px-3 py-2 flex items-center justify-between gap-3 text-[14px]"
                >
                  <a
                    href={`/api/files/${f.id}`}
                    className="text-[var(--ink)] underline truncate"
                  >
                    {f.originalName}
                  </a>
                  <span className="text-[var(--graphite)] tabular-nums shrink-0">
                    {formatBytes(f.sizeBytes)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Submission / resubmission area */}
      <section className="bg-[var(--sheet)] border border-[var(--rule)] p-5 flex flex-col gap-4">
        <h2 className="text-[18px] font-semibold text-[var(--ink)] m-0">
          {submission ? "Resubmit assignment" : "Submit your work"}
        </h2>

        {isClosed ? (
          <p className="text-[14px] text-[var(--redpen)] m-0">
            Submissions for this assignment closed at{" "}
            {formatIST(assignment.cutoff)}. Contact your faculty if you need an
            extension.
          </p>
        ) : (
          <>
            {willTurnOnTimeIntoLate && (
              <p
                role="alert"
                className="text-[14px] text-[var(--redpen)] border border-[var(--redpen)] px-4 py-3 m-0"
              >
                The deadline has passed. Resubmitting now will mark your
                submission as late.
              </p>
            )}

            <FileDropzone
              entries={entries}
              acceptExtensions={assignment.allowedTypes}
              maxFileSizeMb={assignment.maxFileSizeMb}
              maxFiles={assignment.maxFiles}
              disabled={pending}
              onAddFiles={handleAddFiles}
              onRemoveFile={(id) =>
                setEntries((prev) => prev.filter((u) => u.id !== id))
              }
              onRetryFile={(id) => {
                const target = entries.find((u) => u.id === id);
                if (target) runUpload(target.id, target.file, entries.length);
              }}
            />

            {error && (
              <p role="alert" className="text-[14px] text-[var(--redpen)] m-0">
                {error}
              </p>
            )}

            <div className="flex items-center gap-3">
              <Button
                type="button"
                disabled={
                  pending ||
                  hasUploading ||
                  hasUploadErrors ||
                  uploadedTempIds.length === 0
                }
                onClick={handleSubmit}
              >
                {pending
                  ? "Submitting..."
                  : confirmLateReplace
                    ? "Confirm late resubmission"
                    : submission
                      ? "Resubmit assignment"
                      : "Submit assignment"}
              </Button>
              {confirmLateReplace && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setConfirmLateReplace(false)}
                >
                  Cancel
                </Button>
              )}
            </div>
          </>
        )}
      </section>

      {/* Submission history */}
      {history.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[18px] font-semibold text-[var(--ink)] m-0">
            Submission history
          </h2>
          <ul className="list-none m-0 p-0 border border-[var(--rule)] bg-[var(--sheet)] divide-y divide-[var(--rule)]">
            {history.map((entry) => {
              const meta = entry.meta ?? {};
              const isReplaced = entry.action === "SUBMISSION_REPLACED";
              const receiptCode = isReplaced
                ? String(meta.newReceiptCode ?? "")
                : String(meta.receiptCode ?? "");
              const version = isReplaced
                ? Number(meta.newVersion ?? 1)
                : Number(meta.version ?? 1);
              const files = (
                (isReplaced ? meta.newFiles : meta.files) as
                  | Array<{ name: string; sizeBytes: number }>
                  | undefined
              ) ?? [];

              return (
                <li key={entry.id} className="px-4 py-3 text-[14px]">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold text-[var(--ink)] tabular-nums">
                      v{version} · {receiptCode}
                    </span>
                    <span className="text-[13px] text-[var(--graphite)] tabular-nums">
                      {formatIST(entry.createdAt)}
                    </span>
                  </div>
                  {files.length > 0 && (
                    <p className="text-[13px] text-[var(--graphite)] mt-1 mb-0">
                      {files
                        .map((f) => `${f.name} (${formatBytes(f.sizeBytes)})`)
                        .join(", ")}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

