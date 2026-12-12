"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import type { Role } from "@prisma/client";
import { logoutAction } from "@/actions/auth.actions";
import { INSTITUTION_NAME, PRODUCT_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { NotificationBell } from "./NotificationBell";

export interface NavLinkItem {
  href: string;
  label: string;
  exact?: boolean;
}

function formatRoleLabel(role: Role): string {
  switch (role) {
    case "ADMIN":
      return "Administrator";
    case "FACULTY":
      return "Faculty";
    case "STUDENT":
      return "Student";
  }
}

export function AppShell({
  user,
  navItems,
  unreadCount,
  children,
}: {
  user: {
    name: string;
    email: string;
    role: Role;
    rollNumber?: string | null;
  };
  navItems: NavLinkItem[];
  unreadCount: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen flex bg-[var(--paper)] text-[var(--ink)]">
      {/* Left sidebar (240px) separated by the signature 1.5px --redpen vertical margin line */}
      <aside className="w-[240px] shrink-0 bg-[var(--sheet)] border-r-[1.5px] border-[var(--redpen)] flex flex-col justify-between">
        <div>
          <div className="px-6 py-5 border-b border-[var(--rule)]">
            <Link
              href={navItems[0]?.href ?? "/"}
              className="inline-flex items-center gap-2.5 text-[20px] font-bold text-[var(--ink)] no-underline tracking-tight"
            >
              <Image
                src="/logo.svg"
                alt=""
                width={28}
                height={28}
                unoptimized
              />
              <span>{PRODUCT_NAME}</span>
            </Link>
            <p className="text-[13px] text-[var(--graphite)] mt-1 mb-0">
              {formatRoleLabel(user.role)}
            </p>
          </div>

          <nav aria-label="Primary" className="px-3 py-4 flex flex-col gap-1">
            {navItems.map((item) => {
              const active = item.exact
                ? pathname === item.href
                : pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "px-3 py-2 rounded-[4px] text-[14px] no-underline transition-colors duration-150",
                    active
                      ? "bg-[var(--paper)] text-[var(--ink)] font-semibold"
                      : "text-[var(--graphite)] hover:text-[var(--ink)] hover:bg-[var(--paper)]/60"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="px-6 py-4 border-t border-[var(--rule)]">
          <p className="text-[14px] font-semibold text-[var(--ink)] m-0 truncate">
            {user.name}
          </p>
          <p className="text-[13px] text-[var(--graphite)] mt-0.5 mb-3 truncate">
            {user.rollNumber ? `${user.rollNumber}` : user.email}
          </p>
          <form action={logoutAction}>
            <button
              type="submit"
              className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--ink)] hover:text-[var(--redpen)] bg-transparent border-0 p-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </form>
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-[60px] bg-[var(--sheet)] border-b border-[var(--rule)] px-8 flex items-center justify-between">
          <span className="text-[14px] text-[var(--graphite)]">
            {INSTITUTION_NAME}
          </span>
          <div className="flex items-center gap-4">
            <NotificationBell unreadCount={unreadCount} />
          </div>
        </header>

        <main className="flex-1 px-8 py-8">
          <div className="max-w-[1200px]">{children}</div>
        </main>
      </div>
    </div>
  );
}

