import Link from "next/link";
import { cn } from "@/lib/utils";

export function Pagination({
  page,
  totalItems,
  pageSize,
  buildHref,
}: {
  page: number;
  totalItems: number;
  pageSize: number;
  buildHref: (nextPage: number) => string;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  return (
    <div className="flex items-center justify-between pt-4 text-[14px] text-[var(--graphite)] tabular-nums">
      <span>
        Showing {start}–{end} of {totalItems}
      </span>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link
            href={buildHref(page - 1)}
            className="px-3 py-1.5 border border-[var(--rule)] bg-[var(--sheet)] text-[var(--ink)] rounded-[4px] no-underline hover:border-[var(--ink)]"
          >
            Previous
          </Link>
        ) : (
          <span className="px-3 py-1.5 border border-[var(--rule)] text-[var(--graphite)]/60 rounded-[4px]">
            Previous
          </span>
        )}
        <span className="px-2">
          Page {page} of {totalPages}
        </span>
        {page < totalPages ? (
          <Link
            href={buildHref(page + 1)}
            className={cn(
              "px-3 py-1.5 border border-[var(--rule)] bg-[var(--sheet)] text-[var(--ink)] rounded-[4px] no-underline hover:border-[var(--ink)]"
            )}
          >
            Next
          </Link>
        ) : (
          <span className="px-3 py-1.5 border border-[var(--rule)] text-[var(--graphite)]/60 rounded-[4px]">
            Next
          </span>
        )}
      </div>
    </div>
  );
}

