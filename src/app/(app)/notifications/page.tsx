import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { listNotificationsForUser } from "@/server/services/notifications.service";
import { NotificationsClient } from "@/components/notifications/NotificationsClient";

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const actor = await getCurrentActor();
  if (!actor) {
    redirect("/login");
  }

  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);

  const data = await listNotificationsForUser(actor, { page });

  return (
    <NotificationsClient
      items={data.items.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        link: n.link,
        readAt: n.readAt?.toISOString() ?? null,
        createdAt: n.createdAt.toISOString(),
      }))}
      unreadCount={data.unreadCount}
      totalCount={data.totalCount}
      page={data.page}
      pageSize={data.pageSize}
    />
  );
}
