import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { db } from "@/server/db";
import { isAdmin } from "@/server/permissions";
import { listStudentsForAdmin } from "@/server/services/users.service";
import { EmptyState } from "@/components/ui";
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

  const [facultyCount, studentCount, courseCount, courses, studentData] =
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
    ]);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-[28px] font-bold text-[var(--ink)] m-0">
          Institution overview
        </h1>
        <p className="text-[16px] text-[var(--graphite)] mt-1 mb-0">
          Active accounts and courses across the college.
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
