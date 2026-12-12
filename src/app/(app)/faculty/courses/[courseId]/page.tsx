import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { ForbiddenError, isFaculty } from "@/server/permissions";
import { getFacultyCoursePageData } from "@/server/services/assignments.service";
import {
  EmptyState,
  Pagination,
  StatusMarker,
  type StatusKind,
} from "@/components/ui";
import { formatIST, formatRelativeDeadline } from "@/lib/dates";

export default async function FacultyCoursePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const actor = await getCurrentActor();
  if (!actor || !isFaculty(actor)) {
    redirect("/login");
  }

  const { courseId } = await params;
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);

  let data;
  try {
    data = await getFacultyCoursePageData(actor, courseId, { page });
  } catch (error) {
    if (error instanceof ForbiddenError) {
      redirect("/faculty");
    }
    throw error;
  }

  const { course, assignments, totalCount, pageSize } = data;
  const now = new Date();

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
              {course.code} — {course.name}
            </h1>
            <p className="text-[16px] text-[var(--graphite)] mt-1 mb-0">
              {course.term} · {course.enrolledCount} enrolled{" "}
              {course.enrolledCount === 1 ? "student" : "students"}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href={`/faculty/courses/${course.id}/students`}
              className="inline-flex items-center justify-center h-10 px-4 rounded-[4px] border border-[var(--rule)] bg-[var(--sheet)] text-[14px] font-semibold text-[var(--ink)] no-underline hover:border-[var(--ink)]"
            >
              Manage students
            </Link>
            <Link
              href={`/faculty/assignments/new?courseId=${course.id}`}
              className="inline-flex items-center justify-center h-10 px-4 rounded-[4px] bg-[var(--ink)] text-white text-[14px] font-semibold no-underline hover:opacity-92"
            >
              New assignment
            </Link>
          </div>
        </div>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-[20px] font-semibold text-[var(--ink)] m-0">
          Assignments
        </h2>
        {assignments.length === 0 ? (
          <EmptyState
            title="No assignments in this course yet"
            description="Create an assignment to collect submissions from enrolled students."
            action={
              <Link
                href={`/faculty/assignments/new?courseId=${course.id}`}
                className="inline-flex items-center justify-center h-10 px-4 rounded-[4px] bg-[var(--ink)] text-white text-[14px] font-semibold no-underline hover:opacity-92"
              >
                New assignment
              </Link>
            }
          />
        ) : (
          <>
            <div className="border border-[var(--rule)] bg-[var(--sheet)] overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--rule)] bg-[var(--paper)]">
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                      Title
                    </th>
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                      Due date
                    </th>
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                      Status
                    </th>
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                      Submitted
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((a) => (
                    <tr
                      key={a.id}
                      className="border-b border-[var(--rule)] last:border-b-0"
                    >
                      <td className="px-4 py-3 text-[14px]">
                        <Link
                          href={`/faculty/assignments/${a.id}`}
                          className="font-semibold text-[var(--ink)] no-underline hover:underline"
                        >
                          {a.title}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-[14px] tabular-nums">
                        <span className="text-[var(--ink)]">
                          {formatIST(a.dueAt)}
                        </span>
                        <span className="block text-[13px] text-[var(--graphite)]">
                          {formatRelativeDeadline(
                            a.dueAt,
                            now,
                            a.phaseStatus === "closed"
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <StatusMarker status={a.phaseStatus as StatusKind} />
                      </td>
                      <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                        {a.submittedCount} of {a.enrolledCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={data.page}
              totalItems={totalCount}
              pageSize={pageSize}
              buildHref={(nextPage) =>
                nextPage > 1
                  ? `/faculty/courses/${course.id}?page=${nextPage}`
                  : `/faculty/courses/${course.id}`
              }
            />
          </>
        )}
      </section>
    </div>
  );
}

