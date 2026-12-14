import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { isStudent } from "@/server/permissions";
import {
  getStudentDashboardData,
  type StudentDashboardRow,
} from "@/server/services/submissions.service";
import { getStudentAnalytics } from "@/server/services/analytics.service";
import {
  CsvExportButton,
  EmptyState,
  StatusMarker,
  type StatusKind,
} from "@/components/ui";
import { GradeTrendBarChart } from "@/components/charts/GradeTrendBarChart";
import { formatIST, formatRelativeDeadline } from "@/lib/dates";

function GroupHeaderRow({ label }: { label: string }) {
  return (
    <tr className="border-b border-[var(--rule)] bg-[var(--paper)]">
      <th
        colSpan={4}
        scope="colgroup"
        className="px-4 py-2.5 text-[14px] font-semibold text-[var(--ink)] text-left"
      >
        {label}
      </th>
    </tr>
  );
}

function AssignmentRows({
  rows,
  now,
}: {
  rows: StudentDashboardRow[];
  now: Date;
}) {
  return rows.map((row) => (
    <tr
      key={row.id}
      className="border-b border-[var(--rule)] last:border-b-0 hover:bg-[var(--paper)]/55 transition-colors duration-150"
    >
      <td className="px-4 py-3 text-[14px] font-semibold text-[var(--ink)] whitespace-nowrap">
        {row.courseCode}
      </td>
      <td className="px-4 py-3 text-[14px]">
        <Link
          href={`/student/assignments/${row.id}`}
          className="font-semibold text-[var(--ink)] no-underline hover:underline"
        >
          {row.title}
        </Link>
      </td>
      <td className="px-4 py-3 text-[14px] tabular-nums">
        <span className="text-[var(--ink)]">{formatIST(row.dueAt)}</span>
        <span className="block text-[13px] text-[var(--graphite)]">
          {formatRelativeDeadline(row.dueAt, now, row.isClosed)}
        </span>
      </td>
      <td className="px-4 py-3">
        <StatusMarker status={row.status as StatusKind} />
      </td>
    </tr>
  ));
}

export default async function StudentDashboardPage() {
  const actor = await getCurrentActor();
  if (!actor || !isStudent(actor)) {
    redirect("/login");
  }

  const now = new Date();
  const [{ dueSoon, submitted, past }, analytics] = await Promise.all([
    getStudentDashboardData(actor, now),
    getStudentAnalytics(actor, now),
  ]);
  const totalCount = dueSoon.length + submitted.length + past.length;

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-[28px] font-bold text-[var(--ink)] m-0">
          Assignments
        </h1>
        <p className="text-[16px] text-[var(--graphite)] mt-1 mb-0">
          Deadlines, submissions, and released grades across your courses.
        </p>
      </div>

      {/* Summary counts & next 3 deadlines */}
      <div className="grid grid-cols-3 gap-6">
        <div className="bg-[var(--sheet)] border border-[var(--rule)] px-5 py-4">
          <p className="text-[14px] text-[var(--graphite)] m-0">Pending</p>
          <p className="text-[28px] font-bold text-[var(--ink)] tabular-nums mt-1 mb-0">
            {analytics.counts.pending}
          </p>
        </div>
        <div className="bg-[var(--sheet)] border border-[var(--rule)] px-5 py-4">
          <p className="text-[14px] text-[var(--graphite)] m-0">Submitted</p>
          <p className="text-[28px] font-bold text-[var(--ink)] tabular-nums mt-1 mb-0">
            {analytics.counts.submitted}
          </p>
        </div>
        <div className="bg-[var(--sheet)] border border-[var(--rule)] px-5 py-4">
          <p className="text-[14px] text-[var(--graphite)] m-0">Missing</p>
          <p className="text-[28px] font-bold text-[var(--redpen)] tabular-nums mt-1 mb-0">
            {analytics.counts.missing}
          </p>
        </div>
      </div>

      {analytics.nextThreeDeadlines.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[18px] font-semibold text-[var(--ink)] m-0">
            Next deadlines
          </h2>
          <ul className="list-none m-0 p-0 border border-[var(--rule)] bg-[var(--sheet)] divide-y divide-[var(--rule)]">
            {analytics.nextThreeDeadlines.map((d) => (
              <li
                key={d.id}
                className="px-4 py-3 flex items-center justify-between gap-4 text-[14px]"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-[var(--ink)] mr-2">
                    {d.courseCode}
                  </span>
                  <Link
                    href={`/student/assignments/${d.id}`}
                    className="text-[var(--ink)] no-underline hover:underline"
                  >
                    {d.title}
                  </Link>
                </div>
                <span className="text-[var(--graphite)] tabular-nums shrink-0">
                  {formatIST(d.dueAt)} ({formatRelativeDeadline(d.dueAt, now)})
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Assignments table */}
      {totalCount === 0 ? (
        <EmptyState
          title="No assignments published yet"
          description="Published assignments from your enrolled courses will appear here."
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
                  Due date
                </th>
                <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {dueSoon.length > 0 && (
                <>
                  <GroupHeaderRow label="Due soon" />
                  <AssignmentRows rows={dueSoon} now={now} />
                </>
              )}
              {submitted.length > 0 && (
                <>
                  <GroupHeaderRow label="Submitted" />
                  <AssignmentRows rows={submitted} now={now} />
                </>
              )}
              {past.length > 0 && (
                <>
                  <GroupHeaderRow label="Past" />
                  <AssignmentRows rows={past} now={now} />
                </>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Grade trend */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-[20px] font-semibold text-[var(--ink)] m-0">
            Grade trend
          </h2>
          {analytics.gradeTrend.length > 0 && (
            <CsvExportButton
              filename="my-grades.csv"
              headers={["Course", "Assignment", "Marks", "Max marks", "Percentage"]}
              rows={analytics.gradeTrend.map((g) => [
                g.courseCode,
                g.title,
                g.marks,
                g.maxMarks,
                `${g.percentage}%`,
              ])}
            />
          )}
        </div>

        {analytics.gradeTrend.length === 0 ? (
          <EmptyState
            title="No released grades yet"
            description="Your percentage trend across graded assignments will appear here after grades are released."
          />
        ) : (
          <>
            <GradeTrendBarChart
              ariaLabel="Grade percentage trend across released assignments"
              items={analytics.gradeTrend.map((g) => ({
                label: `${g.courseCode}`,
                percentage: g.percentage,
                scoreLabel: `${g.marks}/${g.maxMarks}`,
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
                      Assignment
                    </th>
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                      Marks
                    </th>
                    <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                      Percentage
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.gradeTrend.map((g) => (
                    <tr
                      key={g.assignmentId}
                      className="border-b border-[var(--rule)] last:border-b-0"
                    >
                      <td className="px-4 py-3 text-[14px] font-semibold text-[var(--ink)]">
                        {g.courseCode}
                      </td>
                      <td className="px-4 py-3 text-[14px] text-[var(--ink)]">
                        <Link
                          href={`/student/assignments/${g.assignmentId}`}
                          className="text-[var(--ink)] no-underline hover:underline"
                        >
                          {g.title}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                        {g.marks} / {g.maxMarks}
                      </td>
                      <td className="px-4 py-3 text-[14px] font-semibold text-[var(--ink)] text-right tabular-nums">
                        {g.percentage}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
