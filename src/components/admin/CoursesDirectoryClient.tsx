"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createCourseAction,
  updateCourseAction,
} from "@/actions/admin.actions";
import {
  Button,
  Dialog,
  EmptyState,
  Input,
  Pagination,
  Select,
  useToast,
} from "@/components/ui";

export interface CourseRowItem {
  id: string;
  code: string;
  name: string;
  term: string;
  facultyId: string;
  facultyName: string;
  studentCount: number;
  assignmentCount: number;
}

export interface FacultyOption {
  id: string;
  name: string;
  email: string;
}

export function CoursesDirectoryClient({
  courses,
  facultyOptions,
  totalCount,
  page,
  pageSize,
}: {
  courses: CourseRowItem[];
  facultyOptions: FacultyOption[];
  totalCount: number;
  page: number;
  pageSize: number;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<CourseRowItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const selectOptions = facultyOptions.map((f) => ({
    value: f.id,
    label: `${f.name} (${f.email})`,
  }));

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const formData = new FormData(form);

    startTransition(async () => {
      const res = await createCourseAction(formData);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      form.reset();
      setCreateOpen(false);
      pushToast("Course created");
      router.refresh();
    });
  };

  const handleEdit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      const res = await updateCourseAction(formData);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setEditing(null);
      pushToast("Course updated");
      router.refresh();
    });
  };

  const buildPageHref = (nextPage: number) =>
    nextPage > 1 ? `/admin/courses?page=${nextPage}` : "/admin/courses";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold text-[var(--ink)] m-0">
            Courses
          </h1>
          <p className="text-[16px] text-[var(--graphite)] mt-1 mb-0">
            Create courses and assign active faculty members.
          </p>
        </div>
        <Button
          disabled={facultyOptions.length === 0}
          onClick={() => {
            setError(null);
            setCreateOpen(true);
          }}
        >
          Create course
        </Button>
      </div>

      {facultyOptions.length === 0 && (
        <p className="text-[14px] text-[var(--graphite)] m-0">
          Add and activate at least one faculty member before creating a course.
        </p>
      )}

      {courses.length === 0 ? (
        <EmptyState
          title="No courses yet"
          description="Create a course and assign a faculty member to begin enrolling students."
          action={
            facultyOptions.length > 0 ? (
              <Button
                onClick={() => {
                  setError(null);
                  setCreateOpen(true);
                }}
              >
                Create course
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="border border-[var(--rule)] bg-[var(--sheet)] overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--rule)] bg-[var(--paper)]">
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Code
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Name
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Term
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Faculty
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Students
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Assignments
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {courses.map((c) => (
                  <tr
                    key={c.id}
                    className="border-b border-[var(--rule)] last:border-b-0"
                  >
                    <td className="px-4 py-3 text-[14px] font-semibold text-[var(--ink)]">
                      {c.code}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)]">
                      {c.name}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--graphite)]">
                      {c.term}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)]">
                      {c.facultyName}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                      {c.studentCount}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                      {c.assignmentCount}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setError(null);
                          setEditing(c);
                        }}
                      >
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={page}
            totalItems={totalCount}
            pageSize={pageSize}
            buildHref={buildPageHref}
          />
        </>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create course"
      >
        <form onSubmit={handleCreate} className="flex flex-col gap-4">
          <Input
            name="code"
            label="Course code"
            placeholder="CS401"
            hint="Course codes cannot be changed after creation."
            required
          />
          <Input
            name="name"
            label="Course name"
            placeholder="Compiler Design"
            required
          />
          <Input
            name="term"
            label="Term"
            placeholder="2026-27 Sem 2"
            required
          />
          <Select
            name="facultyId"
            label="Faculty"
            options={selectOptions}
            required
          />
          {error && (
            <p role="alert" className="text-[14px] text-[var(--redpen)] m-0">
              {error}
            </p>
          )}
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Creating..." : "Create course"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit course"
      >
        {editing && (
          <form onSubmit={handleEdit} className="flex flex-col gap-4">
            <input type="hidden" name="courseId" value={editing.id} />
            <Input
              name="codePreview"
              label="Course code"
              value={editing.code}
              disabled
              hint="Course code is locked once created."
            />
            <Input
              name="name"
              label="Course name"
              defaultValue={editing.name}
              required
            />
            <Input
              name="term"
              label="Term"
              defaultValue={editing.term}
              required
            />
            <Select
              name="facultyId"
              label="Faculty"
              defaultValue={editing.facultyId}
              options={selectOptions}
              required
            />
            {error && (
              <p role="alert" className="text-[14px] text-[var(--redpen)] m-0">
                {error}
              </p>
            )}
            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditing(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving..." : "Save changes"}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}

