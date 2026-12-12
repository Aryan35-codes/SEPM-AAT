import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { ForbiddenError, isFaculty } from "@/server/permissions";
import { listCourseStudents } from "@/server/services/users.service";
import { CourseStudentsClient } from "@/components/faculty/CourseStudentsClient";

export default async function FacultyCourseStudentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{
    q?: string;
    sort?: string;
    dir?: string;
    page?: string;
  }>;
}) {
  const actor = await getCurrentActor();
  if (!actor || !isFaculty(actor)) {
    redirect("/login");
  }

  const { courseId } = await params;
  const sp = await searchParams;

  const query = sp.q?.trim() ?? "";
  const sort = sp.sort === "name" ? "name" : "rollNumber";
  const dir = sp.dir === "desc" ? "desc" : "asc";
  const page = Math.max(1, Number(sp.page) || 1);

  let data;
  try {
    data = await listCourseStudents(actor, courseId, {
      query,
      sort,
      dir,
      page,
    });
  } catch (error) {
    if (error instanceof ForbiddenError) {
      redirect("/faculty");
    }
    throw error;
  }

  return (
    <CourseStudentsClient
      course={data.course}
      rows={data.rows.map((r) => ({
        ...r,
        enrolledAt: r.enrolledAt.toISOString(),
      }))}
      totalOverall={data.totalOverall}
      totalCount={data.totalCount}
      page={data.page}
      pageSize={data.pageSize}
      initialQuery={query}
      sort={data.sort}
      dir={data.dir}
    />
  );
}

