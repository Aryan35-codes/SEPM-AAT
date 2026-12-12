"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addFacultyAction,
  deactivateFacultyAction,
  reactivateFacultyAction,
  resendFacultyInviteAction,
} from "@/actions/admin.actions";
import {
  Button,
  Dialog,
  EmptyState,
  Input,
  Pagination,
  StatusMarker,
  useToast,
  type StatusKind,
} from "@/components/ui";
import { formatIST } from "@/lib/dates";
import type { AccountStatus } from "@/server/services/users.service";

export interface FacultyRowItem {
  id: string;
  name: string;
  email: string;
  status: AccountStatus;
  createdAt: string;
  coursesTaught: Array<{ id: string; code: string; name: string }>;
}

export function FacultyDirectoryClient({
  rows,
  totalOverall,
  totalCount,
  page,
  pageSize,
  initialQuery,
}: {
  rows: FacultyRowItem[];
  totalOverall: number;
  totalCount: number;
  page: number;
  pageSize: number;
  initialQuery: string;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [searchValue, setSearchValue] = useState(initialQuery);
  const [addOpen, setAddOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchValue.trim();
    router.push(
      trimmed
        ? `/admin/faculty?q=${encodeURIComponent(trimmed)}`
        : "/admin/faculty"
    );
  };

  const handleAddSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    const form = e.currentTarget;
    const formData = new FormData(form);

    startTransition(async () => {
      const res = await addFacultyAction(formData);
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      form.reset();
      setAddOpen(false);
      pushToast("Faculty added");
      router.refresh();
    });
  };

  const handleResendInvite = (facultyId: string) => {
    setRowError(null);
    startTransition(async () => {
      const res = await resendFacultyInviteAction(facultyId);
      if (!res.ok) {
        setRowError(res.error);
        return;
      }
      pushToast("Invite sent");
      router.refresh();
    });
  };

  const handleToggleActive = (facultyId: string, currentlyActive: boolean) => {
    setRowError(null);
    startTransition(async () => {
      const res = currentlyActive
        ? await deactivateFacultyAction(facultyId)
        : await reactivateFacultyAction(facultyId);
      if (!res.ok) {
        setRowError(res.error);
        return;
      }
      pushToast(currentlyActive ? "Faculty deactivated" : "Faculty reactivated");
      router.refresh();
    });
  };

  const buildPageHref = (nextPage: number) => {
    const params = new URLSearchParams();
    if (initialQuery) params.set("q", initialQuery);
    if (nextPage > 1) params.set("page", String(nextPage));
    const qs = params.toString();
    return qs ? `/admin/faculty?${qs}` : "/admin/faculty";
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold text-[var(--ink)] m-0">
            Faculty
          </h1>
          <p className="text-[16px] text-[var(--graphite)] mt-1 mb-0">
            Manage faculty accounts, course eligibility, and invites.
          </p>
        </div>
        <Button onClick={() => { setFormError(null); setAddOpen(true); }}>
          Add faculty
        </Button>
      </div>

      {totalOverall > 0 && (
        <form
          onSubmit={handleSearchSubmit}
          className="flex items-end gap-3 max-w-[460px]"
        >
          <div className="flex-1">
            <Input
              name="q"
              label="Search faculty"
              placeholder="Search by name or email"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary">
            Search
          </Button>
          {initialQuery && (
            <Button
              type="button"
              variant="quiet"
              onClick={() => {
                setSearchValue("");
                router.push("/admin/faculty");
              }}
            >
              Clear
            </Button>
          )}
        </form>
      )}

      {rowError && (
        <p
          role="alert"
          className="text-[14px] text-[var(--redpen)] bg-[var(--sheet)] border border-[var(--redpen)] px-4 py-3 m-0"
        >
          {rowError}
        </p>
      )}

      {totalOverall === 0 ? (
        <EmptyState
          title="No faculty yet"
          description="No faculty yet. Add your first faculty member to start creating courses."
          action={
            <Button onClick={() => { setFormError(null); setAddOpen(true); }}>
              Add faculty
            </Button>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No matching faculty"
          description="No faculty accounts matched your search. Clear the filter to view everyone."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setSearchValue("");
                router.push("/admin/faculty");
              }}
            >
              Clear search
            </Button>
          }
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
                    Email
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Courses taught
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Status
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)]">
                    Date added
                  </th>
                  <th className="px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((f) => (
                  <tr
                    key={f.id}
                    className="border-b border-[var(--rule)] last:border-b-0"
                  >
                    <td className="px-4 py-3 text-[14px] font-semibold text-[var(--ink)]">
                      {f.name}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--ink)]">
                      {f.email}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--graphite)]">
                      {f.coursesTaught.length > 0
                        ? f.coursesTaught.map((c) => c.code).join(", ")
                        : "None"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusMarker status={f.status as StatusKind} />
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--graphite)] tabular-nums whitespace-nowrap">
                      {formatIST(f.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {f.status === "invited" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={pending}
                            onClick={() => handleResendInvite(f.id)}
                          >
                            Resend invite
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="quiet"
                          disabled={pending}
                          onClick={() =>
                            handleToggleActive(f.id, f.status !== "inactive")
                          }
                        >
                          {f.status === "inactive" ? "Reactivate" : "Deactivate"}
                        </Button>
                      </div>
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

      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add faculty"
      >
        <form onSubmit={handleAddSubmit} className="flex flex-col gap-4">
          <Input
            name="name"
            label="Full name"
            placeholder="Prof. Ananya Deshmukh"
            required
          />
          <Input
            name="email"
            type="email"
            label="College email"
            placeholder="ananya@mvjce.edu.in"
            hint="They will receive an email link to set their password."
            required
          />
          {formError && (
            <p role="alert" className="text-[14px] text-[var(--redpen)] m-0">
              {formError}
            </p>
          )}
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setAddOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Adding..." : "Add faculty"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

