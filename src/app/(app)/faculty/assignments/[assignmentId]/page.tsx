import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { ForbiddenError, isFaculty } from "@/server/permissions";
import {
  getFacultyAssignmentDetail,
  type FacultySubmissionFilter,
} from "@/server/services/assignments.service";
import { FacultyAssignmentDetailClient } from "@/components/faculty/FacultyAssignmentDetailClient";

const VALID_FILTERS = new Set<FacultySubmissionFilter>([
  "all",
  "on_time",
  "late",
  "missing",
  "not_yet_due",
  "ungraded",
  "graded",
]);

export default async function FacultyAssignmentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ assignmentId: string }>;
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const actor = await getCurrentActor();
  if (!actor || !isFaculty(actor)) {
    redirect("/login");
  }

  const { assignmentId } = await params;
  const sp = await searchParams;
  const statusFilter: FacultySubmissionFilter =
    sp.status && VALID_FILTERS.has(sp.status as FacultySubmissionFilter)
      ? (sp.status as FacultySubmissionFilter)
      : "all";
  const page = Math.max(1, Number(sp.page) || 1);

  let data;
  try {
    data = await getFacultyAssignmentDetail(actor, assignmentId, {
      statusFilter,
      page,
    });
  } catch (error) {
    if (error instanceof ForbiddenError) {
      redirect("/faculty");
    }
    throw error;
  }

  const serializeRow = (r: (typeof data.rows)[number]) => ({
    ...r,
    submittedAt: r.submittedAt?.toISOString() ?? null,
    gradedAt: r.gradedAt?.toISOString() ?? null,
  });

  return (
    <FacultyAssignmentDetailClient
      data={{
        ...data,
        reminderCooldown: {
          canSend: data.reminderCooldown.canSend,
          nextAvailableAt:
            data.reminderCooldown.nextAvailableAt?.toISOString() ?? null,
        },
        assignment: {
          ...data.assignment,
          dueAt: data.assignment.dueAt.toISOString(),
          lateUntil: data.assignment.lateUntil?.toISOString() ?? null,
          gradesReleasedAt:
            data.assignment.gradesReleasedAt?.toISOString() ?? null,
        },
        rows: data.rows.map(serializeRow),
        allRows: data.allRows.map(serializeRow),
      }}
    />
  );
}
