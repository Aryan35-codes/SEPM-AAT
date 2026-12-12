import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { isFaculty } from "@/server/permissions";
import { listFacultyCoursesForForm } from "@/server/services/assignments.service";
import { EmptyState } from "@/components/ui";
import { AssignmentForm } from "@/components/faculty/AssignmentForm";

export default async function NewAssignmentPage({
  searchParams,
}: {
  searchParams: Promise<{ courseId?: string }>;
}) {
  const actor = await getCurrentActor();
  if (!actor || !isFaculty(actor)) {
    redirect("/login");
  }

  const sp = await searchParams;
  const courses = await listFacultyCoursesForForm(actor);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/faculty"
          className="text-[14px] text-[var(--graphite)] hover:text-[var(--ink)] no-underline hover:underline"
        >
          ← Overview
        </Link>
        <h1 className="text-[28px] font-bold text-[var(--ink)] mt-2 mb-0">
          New assignment
        </h1>
        <p className="text-[16px] text-[var(--graphite)] mt-1 mb-0">
          Save as a draft or publish directly to enrolled students.
        </p>
      </div>

      {courses.length === 0 ? (
        <EmptyState
          title="No courses assigned"
          description="You need an assigned course before creating an assignment."
        />
      ) : (
        <AssignmentForm courses={courses} defaultCourseId={sp.courseId} />
      )}
    </div>
  );
}

