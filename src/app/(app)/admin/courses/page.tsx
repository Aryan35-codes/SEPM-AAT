import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { isAdmin } from "@/server/permissions";
import {
  listActiveFacultyOptions,
  listCoursesForAdmin,
} from "@/server/services/courses.service";
import { CoursesDirectoryClient } from "@/components/admin/CoursesDirectoryClient";

export default async function AdminCoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const actor = await getCurrentActor();
  if (!actor || !isAdmin(actor)) {
    redirect("/login");
  }

  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);

  const [courseData, facultyOptions] = await Promise.all([
    listCoursesForAdmin(actor, { page }),
    listActiveFacultyOptions(actor),
  ]);

  return (
    <CoursesDirectoryClient
      courses={courseData.courses.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        term: c.term,
        facultyId: c.faculty.id,
        facultyName: c.faculty.name,
        studentCount: c._count.enrollments,
        assignmentCount: c._count.assignments,
      }))}
      facultyOptions={facultyOptions}
      totalCount={courseData.totalCount}
      page={courseData.page}
      pageSize={courseData.pageSize}
    />
  );
}

