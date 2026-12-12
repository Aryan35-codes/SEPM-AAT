"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addStudentAction,
  commitStudentImportAction,
  previewStudentImportAction,
  removeStudentFromCourseAction,
} from "@/actions/faculty-students.actions";
import {
  Button,
  Dialog,
  EmptyState,
  Input,
  Pagination,
  StatusMarker,
  Table,
  useToast,
  type ColumnDef,
  type StatusKind,
} from "@/components/ui";
import { formatIST } from "@/lib/dates";
import type { ImportStudentRowInput } from "@/lib/validation/people";
import type { AccountStatus, ImportPreviewRow } from "@/server/services/users.service";

export interface CourseStudentRow {
  enrollmentId: string;
  studentId: string;
  name: string;
  email: string;
  rollNumber: string;
  status: AccountStatus;
  enrolledAt: string;
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function downloadCsv(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function CourseStudentsClient({
  course,
  rows,
  totalOverall,
  totalCount,
  page,
  pageSize,
  initialQuery,
  sort,
  dir,
}: {
  course: { id: string; code: string; name: string; term: string };
  rows: CourseStudentRow[];
  totalOverall: number;
  totalCount: number;
  page: number;
  pageSize: number;
  initialQuery: string;
  sort: "name" | "rollNumber";
  dir: "asc" | "desc";
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [searchValue, setSearchValue] = useState(initialQuery);
  const [pending, startTransition] = useTransition();

  // Add student dialog state
  const [addOpen, setAddOpen] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [needsReactivation, setNeedsReactivation] = useState(false);

  // Remove student dialog state
  const [removingStudent, setRemovingStudent] = useState<CourseStudentRow | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  // Import students dialog state
  const [importOpen, setImportOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<ImportStudentRowInput[] | null>(null);
  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[] | null>(null);
  const [previewCounts, setPreviewCounts] = useState<{
    add: number;
    enrollExisting: number;
    skip: number;
  } | null>(null);
  const [importSummary, setImportSummary] = useState<{
    addedCount: number;
    enrolledExistingCount: number;
    skippedCount: number;
    skippedRows: ImportPreviewRow[];
  } | null>(null);

  const buildHref = (overrides: {
    q?: string;
    sort?: "name" | "rollNumber";
    dir?: "asc" | "desc";
    page?: number;
  }) => {
    const params = new URLSearchParams();
    const qVal = overrides.q !== undefined ? overrides.q : initialQuery;
    const sortVal = overrides.sort ?? sort;
    const dirVal = overrides.dir ?? dir;
    const pageVal = overrides.page ?? 1;

    if (qVal) params.set("q", qVal);
    if (sortVal !== "rollNumber") params.set("sort", sortVal);
    if (dirVal !== "asc") params.set("dir", dirVal);
    if (pageVal > 1) params.set("page", String(pageVal));

    const qs = params.toString();
    return qs
      ? `/faculty/courses/${course.id}/students?${qs}`
      : `/faculty/courses/${course.id}/students`;
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(buildHref({ q: searchValue.trim(), page: 1 }));
  };

  const handleSort = (key: string) => {
    if (key !== "name" && key !== "rollNumber") return;
    const nextDir = sort === key && dir === "asc" ? "desc" : "asc";
    router.push(buildHref({ sort: key, dir: nextDir, page: 1 }));
  };

  const submitAddStudent = (
    form: HTMLFormElement,
    reactivateIfDeactivated: boolean
  ) => {
    setAddError(null);
    const formData = new FormData(form);
    formData.set("courseId", course.id);
    formData.set(
      "reactivateIfDeactivated",
      reactivateIfDeactivated ? "true" : "false"
    );

    startTransition(async () => {
      const res = await addStudentAction(formData);
      if (!res.ok) {
        setAddError(res.error);
        setNeedsReactivation(Boolean(res.needsReactivation));
        return;
      }
      form.reset();
      setNeedsReactivation(false);
      setAddOpen(false);
      pushToast("Student added");
      router.refresh();
    });
  };

  const handleConfirmRemove = () => {
    if (!removingStudent) return;
    setRemoveError(null);
    startTransition(async () => {
      const res = await removeStudentFromCourseAction(
        course.id,
        removingStudent.studentId
      );
      if (!res.ok) {
        setRemoveError(res.error);
        return;
      }
      setRemovingStudent(null);
      pushToast("Student removed from course");
      router.refresh();
    });
  };

  const handlePreviewFile = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setImportError(null);
    setImportSummary(null);
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      const res = await previewStudentImportAction(course.id, formData);
      if (!res.ok) {
        setImportError(res.error);
        setParsedRows(null);
        setPreviewRows(null);
        setPreviewCounts(null);
        return;
      }
      setParsedRows(res.rows);
      setPreviewRows(res.preview);
      setPreviewCounts(res.counts);
    });
  };

  const handleCommitImport = () => {
    if (!parsedRows) return;
    setImportError(null);
    startTransition(async () => {
      const res = await commitStudentImportAction(course.id, parsedRows);
      if (!res.ok) {
        setImportError(res.error);
        return;
      }
      const importedTotal = res.addedCount + res.enrolledExistingCount;
      setImportSummary({
        addedCount: res.addedCount,
        enrolledExistingCount: res.enrolledExistingCount,
        skippedCount: res.skippedCount,
        skippedRows: res.skippedRows,
      });
      setParsedRows(null);
      setPreviewRows(null);
      setPreviewCounts(null);
      pushToast(
        `${importedTotal} ${importedTotal === 1 ? "student" : "students"} imported. ${res.skippedCount} skipped.`
      );
      router.refresh();
    });
  };

  const downloadTemplate = () => {
    downloadCsv("students-template.csv", "name,email,roll_number\n");
  };

  const downloadSkippedCsv = () => {
    if (!importSummary) return;
    const lines = [
      "name,email,roll_number,reason",
      ...importSummary.skippedRows.map((r) =>
        [
          escapeCsvCell(r.name),
          escapeCsvCell(r.email),
          escapeCsvCell(r.rollNumber),
          escapeCsvCell(r.reason ?? ""),
        ].join(",")
      ),
    ];
    downloadCsv(`${course.code.toLowerCase()}-skipped-students.csv`, lines.join("\n"));
  };

  const columns: ColumnDef<CourseStudentRow>[] = [
    {
      key: "name",
      header: "Name",
      sortable: true,
      cell: (r) => (
        <span className="font-semibold text-[var(--ink)]">{r.name}</span>
      ),
    },
    {
      key: "rollNumber",
      header: "Roll number",
      sortable: true,
      className: "tabular-nums",
      cell: (r) => r.rollNumber,
    },
    {
      key: "email",
      header: "Email",
      cell: (r) => r.email,
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => <StatusMarker status={r.status as StatusKind} />,
    },
    {
      key: "enrolledAt",
      header: "Date added",
      className: "tabular-nums whitespace-nowrap text-[var(--graphite)]",
      cell: (r) => formatIST(r.enrolledAt),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (r) => (
        <Button
          size="sm"
          variant="quiet"
          onClick={() => {
            setRemoveError(null);
            setRemovingStudent(r);
          }}
        >
          Remove from course
        </Button>
      ),
    },
  ];

  const validImportCount = previewCounts
    ? previewCounts.add + previewCounts.enrollExisting
    : 0;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/faculty"
          className="text-[14px] text-[var(--graphite)] hover:text-[var(--ink)] no-underline hover:underline"
        >
          ← Courses
        </Link>
        <div className="flex items-start justify-between gap-4 mt-2">
          <div>
            <h1 className="text-[28px] font-bold text-[var(--ink)] m-0">
              {course.code} — Students
            </h1>
            <p className="text-[16px] text-[var(--graphite)] mt-1 mb-0">
              {course.name} ({course.term})
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Button
              variant="secondary"
              onClick={() => {
                setImportError(null);
                setParsedRows(null);
                setPreviewRows(null);
                setPreviewCounts(null);
                setImportSummary(null);
                setImportOpen(true);
              }}
            >
              Import students
            </Button>
            <Button
              onClick={() => {
                setAddError(null);
                setNeedsReactivation(false);
                setAddOpen(true);
              }}
            >
              Add student
            </Button>
          </div>
        </div>
      </div>

      {totalOverall > 0 && (
        <form
          onSubmit={handleSearch}
          className="flex items-end gap-3 max-w-[480px]"
        >
          <div className="flex-1">
            <Input
              name="q"
              label="Search students"
              placeholder="Search by name, roll number, or email"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary">
            Search
          </Button>
          {initialQuery && (
            <Button
              type="button"
              variant="quiet"
              onClick={() => {
                setSearchValue("");
                router.push(`/faculty/courses/${course.id}/students`);
              }}
            >
              Clear
            </Button>
          )}
        </form>
      )}

      {totalOverall === 0 ? (
        <EmptyState
          title="No students in this course yet"
          description="No students in this course yet. Add students one by one or import a spreadsheet."
          action={
            <div className="flex items-center gap-3">
              <Button
                onClick={() => {
                  setAddError(null);
                  setNeedsReactivation(false);
                  setAddOpen(true);
                }}
              >
                Add student
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setImportError(null);
                  setImportOpen(true);
                }}
              >
                Import students
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <Table
            columns={columns}
            rows={rows}
            rowKey={(r) => r.enrollmentId}
            sortKey={sort}
            sortDir={dir}
            onSort={handleSort}
            emptyTitle="No matching students"
            emptyDescription="No enrolled students matched your search."
            emptyAction={
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchValue("");
                  router.push(`/faculty/courses/${course.id}/students`);
                }}
              >
                Clear search
              </Button>
            }
          />
          <Pagination
            page={page}
            totalItems={totalCount}
            pageSize={pageSize}
            buildHref={(nextPage) => buildHref({ page: nextPage })}
          />
        </>
      )}

      {/* Add one student */}
      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add student"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitAddStudent(e.currentTarget, false);
          }}
          className="flex flex-col gap-4"
        >
          <Input
            name="name"
            label="Full name"
            placeholder="Riya Sharma"
            required
          />
          <Input
            name="rollNumber"
            label="Roll number"
            placeholder="1MV24CS021"
            required
          />
          <Input
            name="email"
            type="email"
            label="College email"
            placeholder="riya@mvjce.edu.in"
            required
          />

          {addError && (
            <p role="alert" className="text-[14px] text-[var(--redpen)] m-0">
              {addError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setAddOpen(false)}
            >
              Cancel
            </Button>
            {needsReactivation ? (
              <Button
                type="button"
                disabled={pending}
                onClick={(e) => {
                  const form = e.currentTarget.closest("form");
                  if (form) submitAddStudent(form, true);
                }}
              >
                {pending ? "Reactivating..." : "Reactivate and enroll"}
              </Button>
            ) : (
              <Button type="submit" disabled={pending}>
                {pending ? "Adding..." : "Add student"}
              </Button>
            )}
          </div>
        </form>
      </Dialog>

      {/* Remove from course confirmation */}
      <Dialog
        open={Boolean(removingStudent)}
        onClose={() => setRemovingStudent(null)}
        title="Remove student from course"
      >
        {removingStudent && (
          <div className="flex flex-col gap-4">
            <p className="text-[15px] text-[var(--ink)] m-0">
              Remove{" "}
              <strong>
                {removingStudent.name} ({removingStudent.rollNumber})
              </strong>{" "}
              from {course.code}? Their account and any existing submissions or
              grades will be kept.
            </p>
            {removeError && (
              <p role="alert" className="text-[14px] text-[var(--redpen)] m-0">
                {removeError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setRemovingStudent(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={pending}
                onClick={handleConfirmRemove}
              >
                {pending ? "Removing..." : "Remove from course"}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Import spreadsheet */}
      <Dialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import students"
        size="lg"
      >
        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between gap-4 border-b border-[var(--rule)] pb-4">
            <p className="text-[14px] text-[var(--graphite)] m-0">
              Upload a <code>.csv</code> or <code>.xlsx</code> file with columns{" "}
              <code>name</code>, <code>email</code>, and{" "}
              <code>roll_number</code> (max 500 rows, 2 MB).
            </p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={downloadTemplate}
            >
              Download template
            </Button>
          </div>

          {!importSummary && (
            <form
              onSubmit={handlePreviewFile}
              className="flex items-end gap-3"
            >
              <div className="flex-1 flex flex-col gap-1.5">
                <label
                  htmlFor="student-import-file"
                  className="text-[14px] font-semibold text-[var(--ink)]"
                >
                  Spreadsheet file
                </label>
                <input
                  id="student-import-file"
                  name="file"
                  type="file"
                  accept=".csv,.xlsx"
                  required
                  className="block w-full text-[14px] text-[var(--ink)] border border-[var(--rule)] rounded-[4px] bg-[var(--sheet)] px-3 py-2"
                />
              </div>
              <Button type="submit" variant="secondary" disabled={pending}>
                {pending ? "Checking..." : "Preview file"}
              </Button>
            </form>
          )}

          {importError && (
            <p role="alert" className="text-[14px] text-[var(--redpen)] m-0">
              {importError}
            </p>
          )}

          {previewRows && previewCounts && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-6 text-[14px] tabular-nums">
                <span>
                  Will be added: <strong>{previewCounts.add}</strong>
                </span>
                <span>
                  Already exists (will be enrolled):{" "}
                  <strong>{previewCounts.enrollExisting}</strong>
                </span>
                <span className="text-[var(--redpen)]">
                  Skipped: <strong>{previewCounts.skip}</strong>
                </span>
              </div>

              <div className="max-h-[300px] overflow-y-auto border border-[var(--rule)]">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[var(--rule)] bg-[var(--paper)] sticky top-0">
                      <th className="px-3 py-2 text-[13px] font-semibold text-[var(--graphite)]">
                        Row
                      </th>
                      <th className="px-3 py-2 text-[13px] font-semibold text-[var(--graphite)]">
                        Name
                      </th>
                      <th className="px-3 py-2 text-[13px] font-semibold text-[var(--graphite)]">
                        Roll number
                      </th>
                      <th className="px-3 py-2 text-[13px] font-semibold text-[var(--graphite)]">
                        Email
                      </th>
                      <th className="px-3 py-2 text-[13px] font-semibold text-[var(--graphite)]">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        className="border-b border-[var(--rule)] last:border-b-0"
                      >
                        <td className="px-3 py-2 text-[13px] text-[var(--graphite)] tabular-nums">
                          {row.rowNumber}
                        </td>
                        <td className="px-3 py-2 text-[13px] text-[var(--ink)]">
                          {row.name || "—"}
                        </td>
                        <td className="px-3 py-2 text-[13px] text-[var(--ink)] tabular-nums">
                          {row.rollNumber || "—"}
                        </td>
                        <td className="px-3 py-2 text-[13px] text-[var(--ink)]">
                          {row.email || "—"}
                        </td>
                        <td className="px-3 py-2 text-[13px]">
                          {row.outcome === "ADD" && (
                            <span className="font-semibold text-[var(--ink)]">
                              Will be added
                            </span>
                          )}
                          {row.outcome === "ENROLL_EXISTING" && (
                            <span className="text-[var(--ink)]">
                              Already exists (will be enrolled)
                            </span>
                          )}
                          {row.outcome === "SKIP" && (
                            <span className="text-[var(--redpen)]">
                              Skipped: {row.reason}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setImportOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={pending || validImportCount === 0}
                  onClick={handleCommitImport}
                >
                  {pending
                    ? "Importing..."
                    : `Import ${validImportCount} ${validImportCount === 1 ? "student" : "students"}`}
                </Button>
              </div>
            </div>
          )}

          {importSummary && (
            <div className="flex flex-col gap-4 border border-[var(--rule)] bg-[var(--paper)] p-4">
              <p className="text-[15px] font-semibold text-[var(--ink)] m-0">
                Import summary
              </p>
              <div className="flex items-center gap-6 text-[14px] tabular-nums">
                <span>
                  Added: <strong>{importSummary.addedCount}</strong>
                </span>
                <span>
                  Already existed & enrolled:{" "}
                  <strong>{importSummary.enrolledExistingCount}</strong>
                </span>
                <span className="text-[var(--redpen)]">
                  Skipped: <strong>{importSummary.skippedCount}</strong>
                </span>
              </div>
              <div className="flex items-center justify-between pt-2">
                {importSummary.skippedCount > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={downloadSkippedCsv}
                  >
                    Download skipped rows CSV
                  </Button>
                ) : (
                  <span />
                )}
                <Button type="button" onClick={() => setImportOpen(false)}>
                  Done
                </Button>
              </div>
            </div>
          )}
        </div>
      </Dialog>
    </div>
  );
}

