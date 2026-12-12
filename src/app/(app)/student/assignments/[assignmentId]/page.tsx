import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { ForbiddenError, isStudent } from "@/server/permissions";
import { getStudentAssignmentDetail } from "@/server/services/submissions.service";
import { StudentAssignmentSubmitClient } from "@/components/student/StudentAssignmentSubmitClient";

export default async function StudentAssignmentDetailPage({
  params,
}: {
  params: Promise<{ assignmentId: string }>;
}) {
  const actor = await getCurrentActor();
  if (!actor || !isStudent(actor)) {
    redirect("/login");
  }

  const { assignmentId } = await params;
  const now = new Date();

  let data;
  try {
    data = await getStudentAssignmentDetail(actor, assignmentId, now);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      redirect("/student");
    }
    throw error;
  }

  return (
    <StudentAssignmentSubmitClient
      initialServerNowIso={now.toISOString()}
      data={{
        ...data,
        assignment: {
          ...data.assignment,
          dueAt: data.assignment.dueAt.toISOString(),
          lateUntil: data.assignment.lateUntil?.toISOString() ?? null,
          cutoff: data.assignment.cutoff.toISOString(),
          gradesReleasedAt:
            data.assignment.gradesReleasedAt?.toISOString() ?? null,
        },
        submission: data.submission
          ? {
              ...data.submission,
              submittedAt: data.submission.submittedAt.toISOString(),
              gradedAt: data.submission.gradedAt?.toISOString() ?? null,
            }
          : null,
        history: data.history.map((h) => ({
          ...h,
          createdAt: h.createdAt.toISOString(),
        })),
      }}
    />
  );
}
