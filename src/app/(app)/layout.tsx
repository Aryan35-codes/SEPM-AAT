import { redirect } from "next/navigation";
import { getSessionResolution } from "@/server/auth";
import { db } from "@/server/db";
import { AppShell, type NavLinkItem } from "@/components/shell/AppShell";

function getNavItems(role: "ADMIN" | "FACULTY" | "STUDENT"): NavLinkItem[] {
  switch (role) {
    case "ADMIN":
      return [
        { href: "/admin", label: "Overview", exact: true },
        { href: "/admin/faculty", label: "Faculty" },
        { href: "/admin/courses", label: "Courses" },
        { href: "/notifications", label: "Notifications" },
      ];
    case "FACULTY":
      return [
        { href: "/faculty", label: "Overview", exact: true },
        { href: "/faculty/assignments/new", label: "New assignment" },
        { href: "/notifications", label: "Notifications" },
      ];
    case "STUDENT":
      return [
        { href: "/student", label: "Assignments", exact: true },
        { href: "/notifications", label: "Notifications" },
      ];
  }
}

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { actor, deactivated } = await getSessionResolution();
  if (deactivated) {
    redirect("/api/auth/clear-session?reason=inactive");
  }
  if (!actor) {
    redirect("/login");
  }

  const unreadCount = await db.notification.count({
    where: { userId: actor.id, readAt: null },
  });

  return (
    <AppShell
      user={actor}
      navItems={getNavItems(actor.role)}
      unreadCount={unreadCount}
    >
      {children}
    </AppShell>
  );
}
