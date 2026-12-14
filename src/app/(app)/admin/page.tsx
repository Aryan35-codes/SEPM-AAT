import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { db } from "@/server/db";
import { isAdmin } from "@/server/permissions";
import { listStudentsForAdmin } from "@/server/services/users.service";
import { getAdminAnalytics } from "@/server/services/analytics.service";
import { CsvExportButton, EmptyState } from "@/components/ui";
import { StackedSubmissionBarChart } from "@/components/charts/StackedSubmissionBarChart";
import { AdminStudentsTable } from "@/components/admin/AdminStudentsTable";

export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ sq?: string; spage?: string }>;
}) {
  const actor = await getCurrentActor();
  if (!actor || !isAdmin(actor)) {
    redirect("/login");
  }

  const params = await searchParams;
  const sq = params.sq?.trim() ?? "";
  const spage = Math.max(1, Number(params.spage) || 1);

  const [facultyCount, studentCount, courseCount, courses, studentData, analytics] =
    await Promise.all([
      db.user.count({ where: { role: "FACULTY", isActive: true } }),
      db.user.count({ where: { role: "STUDENT", isActive: true } }),
      db.course.count(),
      db.course.findMany({
        orderBy: { code: "asc" },
        include: {
          faculty: { select: { name: true, email: true } },
          _count: { select: { enrollments: true, assignments: true } },
        },
      }),
      listStudentsForAdmin(actor, { query: sq, page: spage }),
      getAdminAnalytics(actor),
    ]);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-[28px] font-bold text-[var(--ink)] m-0">
          Institution overview
        </h1>
        <p className="text-[16px] text-[var(--graphite)] mt-1 mb-0">
          Active accounts, courses, submission rates, and grading turnaround.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-6">
        <div className="bg-[var(--sheet)] border border-[var(--rule)] px-5 py-4">
          <p className="text-[14px] text-[var(--graphite)] m-0">Active faculty</p>
          <p className="text-[28px] font-bold text-[var(--ink)] tabular-nums mt-1 mb-0">
            {facultyCount}
          </p>
        </div>
        <div className="bg-[var(--sheet)] border border-[var(--rule)] px-5 py-4">
          <p className="text-[14px] text-[var(--graphite)] m-0">Active students</p>
          <p className="text-[28px] font-bold text-[var(--ink)] tabular-nums mt-1 mb-0">
            {studentCount}
          </p>
        </div>
        <div className="bg-[var(--sheet)] border border-[var(--rule)] px-5 py-4">
          <p className="text-[14px] text-[var(--graphite)] m-0">Courses</p>
          <p className="text-[28px] font-bold text-[var(--ink)] tabular-nums mt-1 mb-0">
            {courseCount}
          </p>
        </div>
      </div>

      {/* Submission and missing rates by course */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-[20px] font-semibold text-[var(--ink)] m-0">
            Submission and missing rates by course
          </h2>
          {analytics.courseRows.length > 0 && (
            <CsvExportButton
              filename="course-submission-rates.csv"
              headers={[
                "Course code",
                "Course name",
                "Faculty",
                "Expected submissions",
                "Submitted",
                "Late",
                "Missing",
                "Submission rate (%)",
                "Late rate (%)",
                "Missing rate (%)",
              ]}
              rows={analytics.courseRows.map((c) => [
                c.code,
                c.name,
                c.facultyName,
                c.expectedSubmissions,
                c.submittedCount,
                c.lateCount,
                c.missingCount,
                c.submissionRatePct,
                c.lateRatePct,
                c.missingRatePct,
              ])}
            />
          )}
        </div>

        {analytics.courseRows.length === 0 ? (
          <EmptyState
            title="No course analytics yet"
            description="Submission rates will appear once courses have past-deadline or closed assignments."
          />
        ) : (
          <>
            <StackedSubmissionBarChart
              ariaLabel="Submission and missing breakdown by course"
              items={analytics.courseRows.map((c) => ({
                label: c.code,
                onTime: Math.max(0, c.submittedCount - c.lateCount),
                late: c.lateCount,
                missing: c.missingCount,
              }))}
            />
            <div className="border border-[var(--rule)] bg-[var(--sheet)] overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--rule)] bg-[var(--paper)]">
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                      Course
                    </th>
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                      Faculty
                    </th>
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                      Submission rate
                    </th>
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                      Late rate
                    </th>
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                      Missing rate
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.courseRows.map((c) => (
                    <tr
                      key={c.courseId}
                      className="border-b border-[var(--rule)] last:border-b-0"
                    >
                      <td className="px-4 py-3 text-[14px] font-semibold text-[var(--ink)]">
                        {c.code} — {c.name}
                      </td>
                      <td className="px-4 py-3 text-[14px] text-[var(--ink)]">
                        {c.facultyName}
                      </td>
                      <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                        {c.submissionRatePct}%
                      </td>
                      <td className="px-4 py-3 text-[14px] text-[var(--graphite)] text-right tabular-nums">
                        {c.lateRatePct}%
                      </td>
                      <td className="px-4 py-3 text-[14px] text-[var(--redpen)] text-right tabular-nums">
                        {c.missingRatePct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Grading turnaround per faculty + Active users by role */}
      <div className="grid grid-cols-2 gap-6 items-start">
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-[20px] font-semibold text-[var(--ink)] m-0">
              Grading turnaround
            </h2>
            {analytics.facultyTurnaround.length > 0 && (
              <CsvExportButton
                filename="faculty-grading-turnaround.csv"
                headers={["Faculty", "Email", "Released assignments", "Avg days after cutoff"]}
                rows={analytics.facultyTurnaround.map((f) => [
                  f.name,
                  f.email,
                  f.releasedCount,
                  f.avgTurnaroundDays ?? "",
                ])}
              />
            )}
          </div>
          {analytics.facultyTurnaround.length === 0 ? (
            <EmptyState
              title="No faculty yet"
              description="Add faculty members to track grading turnaround."
            />
          ) : (
            <div className="border border-[var(--rule)] bg-[var(--sheet)] overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--rule)] bg-[var(--paper)]">
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                      Faculty
                    </th>
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                      Released
                    </th>
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                      Avg days
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.facultyTurnaround.map((f) => (
                    <tr
                      key={f.facultyId}
                      className="border-b border-[var(--rule)] last:border-b-0"
                    >
                      <td className="px-4 py-3 text-[14px] font-semibold text-[var(--ink)]">
                        {f.name}
                      </td>
                      <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                        {f.releasedCount}
                      </td>
                      <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                        {f.avgTurnaroundDays !== null
                          ? `${f.avgTurnaroundDays} d`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-[20px] font-semibold text-[var(--ink)] m-0">
              Active users by role
            </h2>
            <CsvExportButton
              filename="active-users-by-role.csv"
              headers={["Role", "Active", "Inactive"]}
              rows={analytics.usersByRole.map((u) => [
                u.role,
                u.activeCount,
                u.inactiveCount,
              ])}
            />
          </div>
          <div className="border border-[var(--rule)] bg-[var(--sheet)] overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--rule)] bg-[var(--paper)]">
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Role
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Active
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Inactive
                  </th>
                </tr>
              </thead>
              <tbody>
                {analytics.usersByRole.map((u) => (
                  <tr
                    key={u.role}
                    className="border-b border-[var(--rule)] last:border-b-0"
                  >
                    <td className="px-4 py-3 text-[14px] font-semibold text-[var(--ink)]">
                      {u.role}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                      {u.activeCount}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--graphite)] text-right tabular-nums">
                      {u.inactiveCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Courses summary table */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[20px] font-semibold text-[var(--ink)] m-0">
            Courses
          </h2>
          <Link
            href="/admin/courses"
            className="text-[14px] font-semibold text-[var(--ink)] no-underline hover:underline"
          >
            Manage courses
          </Link>
        </div>
        {courses.length === 0 ? (
          <EmptyState
            title="No courses yet"
            description="Courses created by administrators will appear here."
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
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Faculty
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Students
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Assignments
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
                      {course.code}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)]">
                      {course.name}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--graphite)]">
                      {course.term}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)]">
                      {course.faculty.name}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                      {course._count.enrollments}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                      {course._count.assignments}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <AdminStudentsTable
        rows={studentData.rows.map((r) => ({
          ...r,
          createdAt: r.createdAt.toISOString(),
        }))}
        totalCount={studentData.totalCount}
        page={studentData.page}
        pageSize={studentData.pageSize}
        initialQuery={sq}
      />
    </div>
  );
}
