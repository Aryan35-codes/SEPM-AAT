import Link from "next/link";
import { Bell } from "lucide-react";

export function NotificationBell({ unreadCount }: { unreadCount: number }) {
  return (
    <Link
      href="/notifications"
      aria-label={
        unreadCount > 0
          ? `Notifications (${unreadCount} unread)`
          : "Notifications"
      }
      className="relative inline-flex items-center justify-center w-9 h-9 rounded-[4px] border border-[var(--rule)] bg-[var(--sheet)] text-[var(--ink)] hover:border-[var(--ink)] no-underline"
    >
      <Bell className="w-4 h-4" aria-hidden="true" />
      {unreadCount > 0 && (
        <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--redpen)] text-white text-[11px] font-semibold leading-[18px] text-center tabular-nums">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
    </Link>
  );
}

