import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { isStudent } from "@/server/permissions";
import {
  getStudentDashboardData,
  type StudentDashboardRow,
} from "@/server/services/submissions.service";
import { EmptyState, StatusMarker, type StatusKind } from "@/components/ui";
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
  const { dueSoon, submitted, past } = await getStudentDashboardData(actor, now);
  const totalCount = dueSoon.length + submitted.length + past.length;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[28px] font-bold text-[var(--ink)] m-0">
          Assignments
        </h1>
        <p className="text-[16px] text-[var(--graphite)] mt-1 mb-0">
          Deadlines and submissions across your enrolled courses.
        </p>
      </div>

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
    </div>
  );
}
