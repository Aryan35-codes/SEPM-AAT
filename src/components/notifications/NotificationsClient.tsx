"use client";

import Link from "next/link";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { markAllNotificationsReadAction } from "@/actions/notifications.actions";
import { Button, EmptyState, Pagination, useToast } from "@/components/ui";
import { formatIST } from "@/lib/dates";

export interface NotificationRowItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export function NotificationsClient({
  items,
  unreadCount,
  totalCount,
  page,
  pageSize,
}: {
  items: NotificationRowItem[];
  unreadCount: number;
  totalCount: number;
  page: number;
  pageSize: number;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [pending, startTransition] = useTransition();

  const handleMarkAllRead = () => {
    startTransition(async () => {
      await markAllNotificationsReadAction();
      pushToast("All notifications marked as read");
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold text-[var(--ink)] m-0">
            Notifications
          </h1>
          <p className="text-[16px] text-[var(--graphite)] mt-1 mb-0">
            Updates on assignments, submissions, reminders, and released grades.
          </p>
        </div>
        {unreadCount > 0 && (
          <Button
            variant="secondary"
            disabled={pending}
            onClick={handleMarkAllRead}
          >
            {pending ? "Updating..." : "Mark all as read"}
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="No notifications yet"
          description="Alerts about deadlines, submissions, and grades will appear here."
        />
      ) : (
        <>
          <ul className="list-none m-0 p-0 border border-[var(--rule)] bg-[var(--sheet)] divide-y divide-[var(--rule)]">
            {items.map((n) => {
              const unread = !n.readAt;
              return (
                <li
                  key={n.id}
                  className={`px-5 py-4 flex items-start justify-between gap-4 ${
                    unread ? "bg-[var(--paper)]/55" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {unread && (
                        <span
                          aria-label="Unread"
                          className="inline-block w-2 h-2 rounded-full bg-[var(--ink)] shrink-0"
                        />
                      )}
                      {n.link ? (
                        <Link
                          href={n.link}
                          className="text-[15px] font-semibold text-[var(--ink)] no-underline hover:underline"
                        >
                          {n.title}
                        </Link>
                      ) : (
                        <p className="text-[15px] font-semibold text-[var(--ink)] m-0">
                          {n.title}
                        </p>
                      )}
                    </div>
                    <p className="text-[14px] text-[var(--graphite)] mt-1 mb-0">
                      {n.body}
                    </p>
                  </div>
                  <span className="text-[13px] text-[var(--graphite)] tabular-nums shrink-0">
                    {formatIST(n.createdAt)}
                  </span>
                </li>
              );
            })}
          </ul>
          <Pagination
            page={page}
            totalItems={totalCount}
            pageSize={pageSize}
            buildHref={(nextPage) =>
              nextPage > 1
                ? `/notifications?page=${nextPage}`
                : "/notifications"
            }
          />
        </>
      )}
    </div>
  );
}

