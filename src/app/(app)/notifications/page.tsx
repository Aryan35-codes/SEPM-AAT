import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/auth";
import { db } from "@/server/db";
import { EmptyState } from "@/components/ui";
import { formatIST } from "@/lib/dates";

export default async function NotificationsPage() {
  const actor = await getCurrentActor();
  if (!actor) {
    redirect("/login");
  }

  const notifications = await db.notification.findMany({
    where: { userId: actor.id },
    orderBy: { createdAt: "desc" },
    take: 25,
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[28px] font-bold text-[var(--ink)] m-0">
          Notifications
        </h1>
        <p className="text-[16px] text-[var(--graphite)] mt-1 mb-0">
          Updates on assignments, submissions, and released grades.
        </p>
      </div>

      {notifications.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          description="Alerts about deadlines, submissions, and grades will appear here."
        />
      ) : (
        <ul className="list-none m-0 p-0 border border-[var(--rule)] bg-[var(--sheet)] divide-y divide-[var(--rule)]">
          {notifications.map((n) => (
            <li key={n.id} className="px-5 py-4 flex items-start justify-between gap-4">
              <div>
                <p className="text-[15px] font-semibold text-[var(--ink)] m-0">
                  {n.title}
                </p>
                <p className="text-[14px] text-[var(--graphite)] mt-1 mb-0">
                  {n.body}
                </p>
              </div>
              <span className="text-[13px] text-[var(--graphite)] tabular-nums shrink-0">
                {formatIST(n.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

