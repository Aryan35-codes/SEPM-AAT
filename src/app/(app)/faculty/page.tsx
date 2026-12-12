import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { db } from "@/server/db";
import { isFaculty } from "@/server/permissions";
import { deriveFacultyAssignmentStatus } from "@/server/services/assignments.service";
import { EmptyState, StatusMarker, type StatusKind } from "@/components/ui";
import { formatIST } from "@/lib/dates";

export default async function FacultyOverviewPage() {
  const actor = await getCurrentActor();
  if (!actor || !isFaculty(actor)) {
    redirect("/login");
  }

  const courses = await db.course.findMany({
    where: { facultyId: actor.id },
    orderBy: { code: "asc" },
    include: {
      _count: { select: { enrollments: true } },
      assignments: {
        orderBy: { dueAt: "desc" },
        include: { _count: { select: { submissions: true } } },
      },
    },
  });

  const now = new Date();
  const assignments = courses.flatMap((course) =>
    course.assignments.map((a) => ({
      ...a,
      courseCode: course.code,
      courseName: course.name,
      enrolledCount: course._count.enrollments,
      phaseStatus: deriveFacultyAssignmentStatus(a, now),
    }))
  );

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold text-[var(--ink)] m-0">
            Your courses
          </h1>
          <p className="text-[16px] text-[var(--graphite)] mt-1 mb-0">
            Courses and assignments assigned to {actor.name}.
          </p>
        </div>
        {courses.length > 0 && (
          <Link
            href="/faculty/assignments/new"
            className="inline-flex items-center justify-center h-10 px-4 rounded-[4px] bg-[var(--ink)] text-white text-[14px] font-semibold no-underline hover:opacity-92"
          >
            New assignment
          </Link>
        )}
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-[20px] font-semibold text-[var(--ink)] m-0">
          Courses taught
        </h2>
        {courses.length === 0 ? (
          <EmptyState
            title="No courses assigned yet"
            description="Courses assigned to you by an administrator will appear here."
          />
        ) : (
          <div className="border border-[var(--rule)] bg-[var(--sheet)] overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--rule)] bg-[var(--paper)]">
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Code
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Course name
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Term
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Enrolled students
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Assignments
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Manage
                  </th>
                </tr>
              </thead>
              <tbody>
                {courses.map((course) => (
                  <tr
                    key={course.id}
                    className="border-b border-[var(--rule)] last:border-b-0"
                  >
                    <td className="px-4 py-3 text-[14px] font-semibold text-[var(--ink)]">
                      <Link
                        href={`/faculty/courses/${course.id}`}
                        className="text-[var(--ink)] no-underline hover:underline"
                      >
                        {course.code}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)]">
                      <Link
                        href={`/faculty/courses/${course.id}`}
                        className="text-[var(--ink)] no-underline hover:underline"
                      >
                        {course.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--graphite)]">
                      {course.term}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                      {course._count.enrollments}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                      {course.assignments.length}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-4">
                        <Link
                          href={`/faculty/courses/${course.id}`}
                          className="text-[14px] font-semibold text-[var(--ink)] no-underline hover:underline"
                        >
                          Assignments
                        </Link>
                        <Link
                          href={`/faculty/courses/${course.id}/students`}
                          className="text-[14px] font-semibold text-[var(--ink)] no-underline hover:underline"
                        >
                          Students
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-[20px] font-semibold text-[var(--ink)] m-0">
          Assignments
        </h2>
        {assignments.length === 0 ? (
          <EmptyState
            title="No assignments yet"
            description="Assignments you create in your courses will appear here."
          />
        ) : (
          <div className="border border-[var(--rule)] bg-[var(--sheet)] overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--rule)] bg-[var(--paper)]">
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Course
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Title
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Status
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Due
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Submissions
                  </th>
                </tr>
              </thead>
              <tbody>
                {assignments.map((a) => (
                  <tr
                    key={a.id}
                    className="border-b border-[var(--rule)] last:border-b-0"
                  >
                    <td className="px-4 py-3 text-[14px] font-semibold text-[var(--ink)]">
                      {a.courseCode}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)]">
                      <Link
                        href={`/faculty/assignments/${a.id}`}
                        className="font-semibold text-[var(--ink)] no-underline hover:underline"
                      >
                        {a.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <StatusMarker status={a.phaseStatus as StatusKind} />
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--graphite)] tabular-nums">
                      {formatIST(a.dueAt)}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                      {a._count.submissions} of {a.enrolledCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
