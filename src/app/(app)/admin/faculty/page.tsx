import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { isAdmin } from "@/server/permissions";
import { listFacultyForAdmin } from "@/server/services/users.service";
import { FacultyDirectoryClient } from "@/components/admin/FacultyDirectoryClient";

export default async function AdminFacultyPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const actor = await getCurrentActor();
  if (!actor || !isAdmin(actor)) {
    redirect("/login");
  }

  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const page = Math.max(1, Number(params.page) || 1);

  const data = await listFacultyForAdmin(actor, { query, page });

  return (
    <FacultyDirectoryClient
      rows={data.rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      }))}
      totalOverall={data.totalOverall}
      totalCount={data.totalCount}
      page={data.page}
      pageSize={data.pageSize}
      initialQuery={query}
    />
  );
}

