"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setStudentActiveStatusAction } from "@/actions/admin.actions";
import {
  Button,
  EmptyState,
  Input,
  Pagination,
  StatusMarker,
  useToast,
  type StatusKind,
} from "@/components/ui";
import { formatIST } from "@/lib/dates";
import type { AccountStatus } from "@/server/services/users.service";

export interface AdminStudentRow {
  id: string;
  name: string;
  email: string;
  rollNumber: string;
  status: AccountStatus;
  enrollmentCount: number;
  createdAt: string;
}

export function AdminStudentsTable({
  rows,
  totalCount,
  page,
  pageSize,
  initialQuery,
}: {
  rows: AdminStudentRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  initialQuery: string;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [searchValue, setSearchValue] = useState(initialQuery);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchValue.trim();
    router.push(trimmed ? `/admin?sq=${encodeURIComponent(trimmed)}` : "/admin");
  };

  const handleToggle = (studentId: string, currentlyActive: boolean) => {
    setError(null);
    startTransition(async () => {
      const res = await setStudentActiveStatusAction(
        studentId,
        !currentlyActive
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      pushToast(
        currentlyActive ? "Student deactivated" : "Student reactivated"
      );
      router.refresh();
    });
  };

  const buildPageHref = (nextPage: number) => {
    const params = new URLSearchParams();
    if (initialQuery) params.set("sq", initialQuery);
    if (nextPage > 1) params.set("spage", String(nextPage));
    const qs = params.toString();
    return qs ? `/admin?${qs}` : "/admin";
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-[20px] font-semibold text-[var(--ink)] m-0">
            Student accounts
          </h2>
          <p className="text-[14px] text-[var(--graphite)] mt-0.5 mb-0">
            Deactivating a student blocks sign-in across every course immediately.
          </p>
        </div>
        <form onSubmit={handleSearch} className="flex items-end gap-2">
          <Input
            name="sq"
            aria-label="Search students"
            placeholder="Name, roll number, or email"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
          />
          <Button type="submit" variant="secondary">
            Search
          </Button>
          {initialQuery && (
            <Button
              type="button"
              variant="quiet"
              onClick={() => {
                setSearchValue("");
                router.push("/admin");
              }}
            >
              Clear
            </Button>
          )}
        </form>
      </div>

      {error && (
        <p role="alert" className="text-[14px] text-[var(--redpen)] m-0">
          {error}
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState
          title="No matching student accounts"
          description="Student accounts added by faculty will appear here."
        />
      ) : (
        <>
          <div className="border border-[var(--rule)] bg-[var(--sheet)] overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--rule)] bg-[var(--paper)]">
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Name
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Roll number
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Email
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Status
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Courses
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Added
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr
                    key={s.id}
                    className="border-b border-[var(--rule)] last:border-b-0"
                  >
                    <td className="px-4 py-3 text-[14px] font-semibold text-[var(--ink)]">
                      {s.name}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)] tabular-nums">
                      {s.rollNumber}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)]">
                      {s.email}
                    </td>
                    <td className="px-4 py-3">
                      <StatusMarker status={s.status as StatusKind} />
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)] text-right tabular-nums">
                      {s.enrollmentCount}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--graphite)] tabular-nums whitespace-nowrap">
                      {formatIST(s.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="quiet"
                        disabled={pending}
                        onClick={() =>
                          handleToggle(s.id, s.status !== "inactive")
                        }
                      >
                        {s.status === "inactive" ? "Reactivate" : "Deactivate"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={page}
            totalItems={totalCount}
            pageSize={pageSize}
            buildHref={buildPageHref}
          />
        </>
      )}
    </section>
  );
}

