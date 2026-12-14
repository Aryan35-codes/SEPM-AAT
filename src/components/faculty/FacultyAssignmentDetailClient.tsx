"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  closeAssignmentAction,
  deleteDraftAssignmentAction,
  publishAssignmentAction,
} from "@/actions/assignments.actions";
import {
  releaseGradesAction,
  saveGradeAction,
} from "@/actions/grading.actions";
import { sendManualReminderAction } from "@/actions/notifications.actions";
import {
  Button,
  Dialog,
  EmptyState,
  Input,
  Pagination,
  StatusMarker,
  Textarea,
  useToast,
  type StatusKind,
} from "@/components/ui";
import { formatIST, toISTInputValue } from "@/lib/dates";
import { formatAllowedTypesRequirement } from "@/lib/file-validation";
import { formatBytes } from "@/lib/utils";
import type { AllowedFileType } from "@/lib/constants";
import type {
  FacultyAssignmentPhaseStatus,
  FacultySubmissionFilter,
} from "@/server/services/assignments.service";
import { AssignmentForm } from "./AssignmentForm";

export interface FacultyStudentRow {
  studentId: string;
  name: string;
  rollNumber: string;
  email: string;
  status: "on_time" | "late" | "missing" | "not_yet_due";
  hasSubmission: boolean;
  isLate: boolean;
  submittedAt: string | null;
  version: number | null;
  receiptCode: string | null;
  marks: number | null;
  feedback: string | null;
  gradedAt: string | null;
  files: Array<{ id: string; originalName: string; sizeBytes: number }>;
}

export interface FacultyAssignmentDetailView {
  assignment: {
    id: string;
    courseId: string;
    courseCode: string;
    courseName: string;
    courseTerm: string;
    title: string;
    instructions: string;
    maxMarks: number;
    dueAt: string;
    lateUntil: string | null;
    allowedTypes: AllowedFileType[];
    maxFileSizeMb: number;
    maxFiles: number;
    status: "DRAFT" | "PUBLISHED" | "CLOSED";
    gradesReleasedAt: string | null;
    phaseStatus: FacultyAssignmentPhaseStatus;
    attachments: Array<{ id: string; originalName: string; sizeBytes: number }>;
  };
  gradingOpen: boolean;
  reminderCooldown: {
    canSend: boolean;
    nextAvailableAt: string | null;
  };
  hasSubmissions: boolean;
  hasGradedSubmissions: boolean;
  counts: {
    onTime: number;
    late: number;
    missing: number;
    notYetDue: number;
    graded: number;
    ungraded: number;
  };
  totalCount: number;
  page: number;
  pageSize: number;
  statusFilter: FacultySubmissionFilter;
  rows: FacultyStudentRow[];
  allRows: FacultyStudentRow[];
}

const PRE_CLOSE_FILTERS: Array<{ id: FacultySubmissionFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "on_time", label: "On time" },
  { id: "late", label: "Late" },
  { id: "missing", label: "Missing" },
  { id: "not_yet_due", label: "Not yet due" },
];

const GRADING_FILTERS: Array<{
  id: "all" | "ungraded" | "graded" | "late" | "missing";
  label: string;
}> = [
  { id: "all", label: "All" },
  { id: "ungraded", label: "Ungraded" },
  { id: "graded", label: "Graded" },
  { id: "late", label: "Late" },
  { id: "missing", label: "Missing" },
];

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function FacultyAssignmentDetailClient({
  data,
}: {
  data: FacultyAssignmentDetailView;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [closeDialogOpen, setCloseDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [releaseDialogOpen, setReleaseDialogOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { assignment, counts, rows, allRows, gradingOpen } = data;

  // Grading workspace state
  const [gradingFilter, setGradingFilter] = useState<
    "all" | "ungraded" | "graded" | "late" | "missing"
  >("all");
  const filteredGradingRows = allRows.filter((r) => {
    if (gradingFilter === "all") return true;
    if (gradingFilter === "ungraded") return r.hasSubmission && r.marks === null;
    if (gradingFilter === "graded") return r.hasSubmission && r.marks !== null;
    return r.status === gradingFilter;
  });

  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    () =>
      allRows.find((r) => r.hasSubmission && r.marks === null)?.studentId ??
      allRows[0]?.studentId ??
      ""
  );

  const selectedStudent =
    filteredGradingRows.find((r) => r.studentId === selectedStudentId) ??
    allRows.find((r) => r.studentId === selectedStudentId) ??
    filteredGradingRows[0] ??
    null;

  const [marksDraft, setMarksDraft] = useState<string>(() =>
    selectedStudent?.marks !== null && selectedStudent?.marks !== undefined
      ? String(selectedStudent.marks)
      : ""
  );
  const [feedbackDraft, setFeedbackDraft] = useState<string>(
    () => selectedStudent?.feedback ?? ""
  );
  const [gradeError, setGradeError] = useState<string | null>(null);

  const selectStudent = (student: FacultyStudentRow) => {
    setSelectedStudentId(student.studentId);
    setMarksDraft(
      student.marks !== null && student.marks !== undefined
        ? String(student.marks)
        : ""
    );
    setFeedbackDraft(student.feedback ?? "");
    setGradeError(null);
  };

  const handlePublish = () => {
    setActionError(null);
    startTransition(async () => {
      const res = await publishAssignmentAction(assignment.id);
      if (!res.ok) {
        setActionError(res.error);
        return;
      }
      pushToast("Assignment published");
      router.refresh();
    });
  };

  const handleCloseNow = () => {
    setActionError(null);
    startTransition(async () => {
      const res = await closeAssignmentAction(assignment.id);
      if (!res.ok) {
        setActionError(res.error);
        setCloseDialogOpen(false);
        return;
      }
      setCloseDialogOpen(false);
      pushToast("Assignment closed");
      router.refresh();
    });
  };

  const handleDeleteDraft = () => {
    setActionError(null);
    startTransition(async () => {
      const res = await deleteDraftAssignmentAction(assignment.id);
      if (!res.ok) {
        setActionError(res.error);
        setDeleteDialogOpen(false);
        return;
      }
      setDeleteDialogOpen(false);
      pushToast("Draft deleted");
      router.push(`/faculty/courses/${res.courseId}`);
    });
  };

  const handleSaveGrade = (advanceNext: boolean) => {
    if (!selectedStudent || !selectedStudent.hasSubmission) return;
    setGradeError(null);

    const trimmedMarks = marksDraft.trim();
    if (!trimmedMarks) {
      setGradeError("Enter marks before saving.");
      return;
    }
    const numericMarks = Number(trimmedMarks);
    if (
      !Number.isInteger(numericMarks) ||
      numericMarks < 0 ||
      numericMarks > assignment.maxMarks
    ) {
      setGradeError(`Marks must be a whole number from 0 to ${assignment.maxMarks}.`);
      return;
    }

    startTransition(async () => {
      const res = await saveGradeAction({
        assignmentId: assignment.id,
        studentId: selectedStudent.studentId,
        marks: numericMarks,
        feedback: feedbackDraft,
      });
      if (!res.ok) {
        setGradeError(res.error);
        return;
      }
      pushToast("Grade saved");

      if (advanceNext) {
        const currentIdx = filteredGradingRows.findIndex(
          (r) => r.studentId === selectedStudent.studentId
        );
        const nextSub =
          filteredGradingRows
            .slice(currentIdx + 1)
            .find((r) => r.hasSubmission) ??
          filteredGradingRows.find(
            (r) =>
              r.hasSubmission && r.studentId !== selectedStudent.studentId
          );
        if (nextSub) {
          selectStudent(nextSub);
        }
      }

      router.refresh();
    });
  };

  const handleReleaseGrades = () => {
    setActionError(null);
    startTransition(async () => {
      const res = await releaseGradesAction(assignment.id);
      if (!res.ok) {
        setActionError(res.error);
        setReleaseDialogOpen(false);
        return;
      }
      setReleaseDialogOpen(false);
      pushToast("Grades released");
      router.refresh();
    });
  };

  const handleSendManualReminder = () => {
    setActionError(null);
    startTransition(async () => {
      const res = await sendManualReminderAction(assignment.id);
      if (!res.ok) {
        setActionError(res.error);
        return;
      }
      pushToast(
        `Reminder sent to ${res.sentCount} ${res.sentCount === 1 ? "student" : "students"}`
      );
      router.refresh();
    });
  };

  const handleExportGradesCsv = () => {
    const header = "roll number,name,status,late,marks,max marks";
    const lines = allRows.map((r) => {
      const statusLabel =
        r.status === "missing"
          ? "Missing"
          : r.marks !== null
            ? "Graded"
            : r.isLate
              ? "Late"
              : "Submitted";
      return [
        escapeCsvCell(r.rollNumber),
        escapeCsvCell(r.name),
        escapeCsvCell(statusLabel),
        r.isLate ? "Yes" : "No",
        r.marks !== null ? String(r.marks) : "",
        String(assignment.maxMarks),
      ].join(",");
    });
    const csv = [header, ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${assignment.courseCode.toLowerCase()}-grades.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const buildFilterHref = (nextFilter: FacultySubmissionFilter, nextPage = 1) => {
    const params = new URLSearchParams();
    if (nextFilter !== "all") params.set("status", nextFilter);
    if (nextPage > 1) params.set("page", String(nextPage));
    const qs = params.toString();
    return qs
      ? `/faculty/assignments/${assignment.id}?${qs}`
      : `/faculty/assignments/${assignment.id}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href={`/faculty/courses/${assignment.courseId}`}
          className="text-[14px] text-[var(--graphite)] hover:text-[var(--ink)] no-underline hover:underline"
        >
          ← {assignment.courseCode}
        </Link>

        <div className="flex items-start justify-between gap-4 mt-2">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-[28px] font-bold text-[var(--ink)] m-0">
                {assignment.title}
              </h1>
              <StatusMarker status={assignment.phaseStatus as StatusKind} />
            </div>
            <p className="text-[15px] text-[var(--graphite)] mt-1 mb-0">
              {assignment.courseCode} — {assignment.courseName} · Max marks:{" "}
              <span className="tabular-nums">{assignment.maxMarks}</span>
            </p>
            <p className="text-[14px] text-[var(--ink)] mt-1 mb-0 tabular-nums">
              Due: {formatIST(assignment.dueAt)}
              {assignment.lateUntil
                ? ` · Late window until ${formatIST(assignment.lateUntil)}`
                : " · No late submissions"}
            </p>
            {assignment.gradesReleasedAt && (
              <p className="text-[14px] font-semibold text-[var(--ink)] mt-1 mb-0 tabular-nums">
                Grades released: {formatIST(assignment.gradesReleasedAt)}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
            {data.hasSubmissions && (
              <a
                href={`/api/assignments/${assignment.id}/download-all`}
                className="inline-flex items-center justify-center h-10 px-4 rounded-[4px] border border-[var(--rule)] bg-[var(--sheet)] text-[14px] font-semibold text-[var(--ink)] no-underline hover:border-[var(--ink)]"
              >
                Download all (ZIP)
              </a>
            )}
            {gradingOpen && (
              <Button variant="secondary" onClick={handleExportGradesCsv}>
                Export grades (CSV)
              </Button>
            )}
            {assignment.status !== "CLOSED" && (
              <Button
                variant="secondary"
                onClick={() => {
                  setActionError(null);
                  setEditing((prev) => !prev);
                }}
              >
                {editing ? "Close editor" : "Edit"}
              </Button>
            )}
            {assignment.status === "DRAFT" && (
              <>
                <Button disabled={pending} onClick={handlePublish}>
                  Publish
                </Button>
                <Button
                  variant="quiet"
                  disabled={pending}
                  onClick={() => setDeleteDialogOpen(true)}
                >
                  Delete draft
                </Button>
              </>
            )}
            {assignment.status === "PUBLISHED" && !gradingOpen && (
              <Button
                variant="secondary"
                disabled={pending || !data.reminderCooldown.canSend}
                title={
                  !data.reminderCooldown.canSend &&
                  data.reminderCooldown.nextAvailableAt
                    ? `Available after ${formatIST(data.reminderCooldown.nextAvailableAt)}`
                    : undefined
                }
                onClick={handleSendManualReminder}
              >
                {data.reminderCooldown.canSend
                  ? "Remind students who haven't submitted"
                  : `Reminder sent (next ${formatIST(data.reminderCooldown.nextAvailableAt!)})`}
              </Button>
            )}
            {assignment.status === "PUBLISHED" && (
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => setCloseDialogOpen(true)}
              >
                Close now
              </Button>
            )}
            {gradingOpen && !assignment.gradesReleasedAt && (
              <Button
                disabled={pending}
                onClick={() => setReleaseDialogOpen(true)}
              >
                Release grades
              </Button>
            )}
          </div>
        </div>
      </div>

      {actionError && (
        <p
          role="alert"
          className="text-[14px] text-[var(--redpen)] bg-[var(--sheet)] border border-[var(--redpen)] px-4 py-3 m-0"
        >
          {actionError}
        </p>
      )}

      {editing ? (
        <AssignmentForm
          courses={[
            {
              id: assignment.courseId,
              code: assignment.courseCode,
              name: assignment.courseName,
              term: assignment.courseTerm,
            },
          ]}
          initial={{
            assignmentId: assignment.id,
            courseId: assignment.courseId,
            title: assignment.title,
            instructions: assignment.instructions,
            maxMarks: assignment.maxMarks,
            dueAtIST: toISTInputValue(assignment.dueAt),
            allowLate: Boolean(assignment.lateUntil),
            lateUntilIST: assignment.lateUntil
              ? toISTInputValue(assignment.lateUntil)
              : "",
            allowedTypes: assignment.allowedTypes,
            maxFileSizeMb: assignment.maxFileSizeMb,
            maxFiles: assignment.maxFiles,
            status: assignment.status,
            hasSubmissions: data.hasSubmissions,
            hasGradedSubmissions: data.hasGradedSubmissions,
            existingAttachments: assignment.attachments,
          }}
          onSuccessEdit={() => setEditing(false)}
        />
      ) : (
        <div className="bg-[var(--sheet)] border border-[var(--rule)] p-5 flex flex-col gap-3">
          <p className="text-[14px] text-[var(--graphite)] m-0">
            Submission rules:{" "}
            <span className="text-[var(--ink)]">
              {formatAllowedTypesRequirement({
                allowedTypes: assignment.allowedTypes,
                maxFiles: assignment.maxFiles,
                maxFileSizeMb: assignment.maxFileSizeMb,
              })}
            </span>
          </p>
          {assignment.instructions ? (
            <p className="text-[15px] text-[var(--ink)] whitespace-pre-wrap m-0">
              {assignment.instructions}
            </p>
          ) : null}
          {assignment.attachments.length > 0 && (
            <div className="pt-1">
              <p className="text-[14px] font-semibold text-[var(--ink)] m-0 mb-1.5">
                Attachments
              </p>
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
        </div>
      )}

      {/* Counts */}
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-[var(--sheet)] border border-[var(--rule)] px-4 py-3">
          <p className="text-[13px] text-[var(--graphite)] m-0">On time</p>
          <p className="text-[24px] font-bold text-[var(--ink)] tabular-nums mt-0.5 mb-0">
            {counts.onTime}
          </p>
        </div>
        <div className="bg-[var(--sheet)] border border-[var(--rule)] px-4 py-3">
          <p className="text-[13px] text-[var(--graphite)] m-0">Late</p>
          <p className="text-[24px] font-bold text-[var(--redpen)] tabular-nums mt-0.5 mb-0">
            {counts.late}
          </p>
        </div>
        <div className="bg-[var(--sheet)] border border-[var(--rule)] px-4 py-3">
          <p className="text-[13px] text-[var(--graphite)] m-0">Missing</p>
          <p className="text-[24px] font-bold text-[var(--redpen)] tabular-nums mt-0.5 mb-0">
            {counts.missing}
          </p>
        </div>
        <div className="bg-[var(--sheet)] border border-[var(--rule)] px-4 py-3">
          <p className="text-[13px] text-[var(--graphite)] m-0">
            {gradingOpen ? "Graded" : "Not yet due"}
          </p>
          <p className="text-[24px] font-bold text-[var(--ink)] tabular-nums mt-0.5 mb-0">
            {gradingOpen
              ? `${counts.graded} / ${counts.onTime + counts.late}`
              : counts.notYetDue}
          </p>
        </div>
      </div>

      {/* Grading workspace (after cutoff or closed early) vs pre-cutoff read-only table */}
      {gradingOpen ? (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-[20px] font-semibold text-[var(--ink)] m-0">
              Grading
            </h2>
            <div className="flex items-center gap-2">
              {GRADING_FILTERS.map((opt) => {
                const active = gradingFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setGradingFilter(opt.id)}
                    className={`px-3 py-1.5 rounded-[4px] text-[13px] font-semibold border cursor-pointer ${
                      active
                        ? "bg-[var(--ink)] text-white border-[var(--ink)]"
                        : "bg-[var(--sheet)] text-[var(--ink)] border-[var(--rule)] hover:border-[var(--ink)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {allRows.length === 0 ? (
            <EmptyState
              title="No enrolled students"
              description="Enroll students in this course to collect and grade submissions."
            />
          ) : (
            <div className="grid grid-cols-[1.1fr_1fr] gap-6 items-start">
              {/* Left: student list */}
              <div className="border border-[var(--rule)] bg-[var(--sheet)] overflow-x-auto">
                {filteredGradingRows.length === 0 ? (
                  <div className="p-6 text-[14px] text-[var(--graphite)]">
                    No students match this filter.
                  </div>
                ) : (
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[var(--rule)] bg-[var(--paper)]">
                        <th className="px-3 py-2.5 text-[13px] font-semibold text-[var(--graphite)]">
                          Roll number
                        </th>
                        <th className="px-3 py-2.5 text-[13px] font-semibold text-[var(--graphite)]">
                          Name
                        </th>
                        <th className="px-3 py-2.5 text-[13px] font-semibold text-[var(--graphite)]">
                          Status
                        </th>
                        <th className="px-3 py-2.5 text-[13px] font-semibold text-[var(--graphite)] text-right">
                          Marks
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredGradingRows.map((r) => {
                        const selected =
                          selectedStudent?.studentId === r.studentId;
                        const statusKind: StatusKind =
                          r.status === "missing"
                            ? "missing"
                            : r.marks !== null
                              ? "graded"
                              : r.isLate
                                ? "late"
                                : "submitted";

                        return (
                          <tr
                            key={r.studentId}
                            onClick={() => selectStudent(r)}
                            className={`border-b border-[var(--rule)] last:border-b-0 cursor-pointer ${
                              selected
                                ? "bg-[var(--paper)]"
                                : "hover:bg-[var(--paper)]/55"
                            }`}
                          >
                            <td className="px-3 py-2.5 text-[14px] tabular-nums text-[var(--ink)]">
                              {r.rollNumber}
                            </td>
                            <td className="px-3 py-2.5 text-[14px] font-semibold text-[var(--ink)]">
                              {r.name}
                            </td>
                            <td className="px-3 py-2.5">
                              <StatusMarker status={statusKind} />
                            </td>
                            <td className="px-3 py-2.5 text-[14px] text-right tabular-nums">
                              {r.marks !== null
                                ? `${r.marks}/${assignment.maxMarks}`
                                : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Right: grade panel */}
              <div className="bg-[var(--sheet)] border border-[var(--rule)] p-5 flex flex-col gap-4">
                {selectedStudent ? (
                  <>
                    <div className="border-b border-[var(--rule)] pb-3">
                      <p className="text-[18px] font-bold text-[var(--ink)] m-0">
                        {selectedStudent.name}
                      </p>
                      <p className="text-[14px] text-[var(--graphite)] mt-0.5 mb-0 tabular-nums">
                        {selectedStudent.rollNumber}
                        {selectedStudent.submittedAt
                          ? ` · Submitted ${formatIST(selectedStudent.submittedAt)} (v${selectedStudent.version})`
                          : " · No submission"}
                      </p>
                    </div>

                    {!selectedStudent.hasSubmission ? (
                      <p className="text-[14px] text-[var(--redpen)] m-0">
                        This student did not submit work before the cutoff and
                        cannot be graded.
                      </p>
                    ) : (
                      <>
                        <div>
                          <p className="text-[14px] font-semibold text-[var(--ink)] m-0 mb-1.5">
                            Submitted files
                          </p>
                          <ul className="list-none m-0 p-0 flex flex-col gap-1.5">
                            {selectedStudent.files.map((f) => (
                              <li key={f.id}>
                                <a
                                  href={`/api/files/${f.id}`}
                                  className="text-[14px] text-[var(--ink)] underline"
                                >
                                  {f.originalName} ({formatBytes(f.sizeBytes)})
                                </a>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <Input
                          name="marks"
                          type="number"
                          label={`Marks (0 to ${assignment.maxMarks})`}
                          min={0}
                          max={assignment.maxMarks}
                          value={marksDraft}
                          onChange={(e) => setMarksDraft(e.target.value)}
                        />

                        <div>
                          <label
                            htmlFor="grade-feedback"
                            className="block font-redpen text-[18px] font-bold text-[var(--redpen)] mb-1"
                          >
                            Feedback
                          </label>
                          <Textarea
                            id="grade-feedback"
                            name="feedback"
                            value={feedbackDraft}
                            onChange={(e) => setFeedbackDraft(e.target.value)}
                            placeholder="Optional written feedback for the student..."
                          />
                        </div>

                        {gradeError && (
                          <p
                            role="alert"
                            className="text-[14px] text-[var(--redpen)] m-0"
                          >
                            {gradeError}
                          </p>
                        )}

                        <div className="flex items-center gap-2 pt-1">
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={pending}
                            onClick={() => handleSaveGrade(false)}
                          >
                            Save
                          </Button>
                          <Button
                            type="button"
                            disabled={pending}
                            onClick={() => handleSaveGrade(true)}
                          >
                            Save and next
                          </Button>
                        </div>
                      </>
                    )}
                  </>
                ) : (
                  <p className="text-[14px] text-[var(--graphite)] m-0">
                    Select a student from the list to view files and grade.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-[20px] font-semibold text-[var(--ink)] m-0">
                Student submissions
              </h2>
              <p className="text-[14px] text-[var(--graphite)] mt-0.5 mb-0">
                Grading opens after the cutoff or when you close this
                assignment early.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {PRE_CLOSE_FILTERS.map((opt) => {
                const active = data.statusFilter === opt.id;
                return (
                  <Link
                    key={opt.id}
                    href={buildFilterHref(opt.id)}
                    className={`px-3 py-1.5 rounded-[4px] text-[13px] font-semibold no-underline border ${
                      active
                        ? "bg-[var(--ink)] text-white border-[var(--ink)]"
                        : "bg-[var(--sheet)] text-[var(--ink)] border-[var(--rule)] hover:border-[var(--ink)]"
                    }`}
                  >
                    {opt.label}
                  </Link>
                );
              })}
            </div>
          </div>

          {rows.length === 0 ? (
            <EmptyState
              title="No students match this filter"
              description="Adjust the status filter or enroll students in this course."
            />
          ) : (
            <>
              <div className="border border-[var(--rule)] bg-[var(--sheet)] overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[var(--rule)] bg-[var(--paper)]">
                      <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                        Name
                      </th>
                      <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                        Roll number
                      </th>
                      <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                        Status
                      </th>
                      <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                        Submitted at
                      </th>
                      <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                        Version
                      </th>
                      <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                        Files
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr
                        key={r.studentId}
                        className="border-b border-[var(--rule)] last:border-b-0"
                      >
                        <td className="px-4 py-3 text-[14px] font-semibold text-[var(--ink)]">
                          {r.name}
                        </td>
                        <td className="px-4 py-3 text-[14px] text-[var(--ink)] tabular-nums">
                          {r.rollNumber}
                        </td>
                        <td className="px-4 py-3">
                          <StatusMarker status={r.status as StatusKind} />
                        </td>
                        <td className="px-4 py-3 text-[14px] text-[var(--graphite)] tabular-nums whitespace-nowrap">
                          {r.submittedAt ? formatIST(r.submittedAt) : "—"}
                        </td>
                        <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                          {r.version !== null ? `v${r.version}` : "—"}
                        </td>
                        <td className="px-4 py-3 text-[14px]">
                          {r.files.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {r.files.map((f) => (
                                <a
                                  key={f.id}
                                  href={`/api/files/${f.id}`}
                                  className="text-[13px] text-[var(--ink)] underline"
                                >
                                  {f.originalName}
                                </a>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[var(--graphite)]">0</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={data.page}
                totalItems={data.totalCount}
                pageSize={data.pageSize}
                buildHref={(nextPage) =>
                  buildFilterHref(data.statusFilter, nextPage)
                }
              />
            </>
          )}
        </section>
      )}

      <Dialog
        open={closeDialogOpen}
        onClose={() => setCloseDialogOpen(false)}
        title="Close assignment"
      >
        <div className="flex flex-col gap-4">
          <p className="text-[15px] text-[var(--ink)] m-0">
            Closing <strong>{assignment.title}</strong> will stop all new
            submissions immediately and open grading.
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setCloseDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button disabled={pending} onClick={handleCloseNow}>
              {pending ? "Closing..." : "Close now"}
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={releaseDialogOpen}
        onClose={() => setReleaseDialogOpen(false)}
        title="Release grades"
      >
        <div className="flex flex-col gap-4">
          <p className="text-[15px] text-[var(--ink)] m-0">
            Releasing grades publishes marks and feedback to students and cannot
            be undone.
          </p>
          <ul className="list-none m-0 p-3 border border-[var(--rule)] bg-[var(--paper)] flex flex-col gap-1 text-[14px] tabular-nums">
            <li>
              Graded: <strong>{counts.graded}</strong>
            </li>
            <li>
              Ungraded: <strong>{counts.ungraded}</strong>
            </li>
            <li className="text-[var(--redpen)]">
              Missing: <strong>{counts.missing}</strong>
            </li>
          </ul>
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setReleaseDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button disabled={pending} onClick={handleReleaseGrades}>
              {pending ? "Releasing..." : "Release grades"}
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        title="Delete draft"
      >
        <div className="flex flex-col gap-4">
          <p className="text-[15px] text-[var(--ink)] m-0">
            Delete draft <strong>{assignment.title}</strong> and its attached
            files? This cannot be undone.
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setDeleteDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button disabled={pending} onClick={handleDeleteDraft}>
              {pending ? "Deleting..." : "Delete draft"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
