"use client";

import type { ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ColumnDef<T> {
  key: string;
  header: string;
  sortable?: boolean;
  align?: "left" | "right";
  className?: string;
  cell: (row: T) => ReactNode;
}

export function Table<T>({
  columns,
  rows,
  rowKey,
  sortKey,
  sortDir,
  onSort,
  emptyTitle = "No records found",
  emptyDescription = "There are no rows to display.",
  emptyAction,
}: {
  columns: ColumnDef<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  sortKey?: string;
  sortDir?: "asc" | "desc";
  onSort?: (key: string) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
}) {
  if (rows.length === 0) {
    return (
      <div className="border border-[var(--rule)] bg-[var(--sheet)] px-6 py-8">
        <p className="text-[16px] font-semibold text-[var(--ink)] m-0">
          {emptyTitle}
        </p>
        <p className="text-[14px] text-[var(--graphite)] mt-1 mb-0">
          {emptyDescription}
        </p>
        {emptyAction ? <div className="mt-4">{emptyAction}</div> : null}
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto border border-[var(--rule)] bg-[var(--sheet)] rounded-none">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-[var(--rule)] bg-[var(--paper)]">
            {columns.map((col) => {
              const isSorted = sortKey === col.key;
              return (
                <th
                  key={col.key}
                  scope="col"
                  className={cn(
                    "px-4 py-3 text-[14px] font-semibold text-[var(--graphite)] whitespace-nowrap",
                    col.align === "right" && "text-right",
                    col.className
                  )}
                >
                  {col.sortable && onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort(col.key)}
                      className={cn(
                        "inline-flex items-center gap-1 font-semibold text-[var(--graphite)] hover:text-[var(--ink)] cursor-pointer bg-transparent border-0 p-0",
                        col.align === "right" && "flex-row-reverse"
                      )}
                    >
                      <span>{col.header}</span>
                      {isSorted ? (
                        sortDir === "asc" ? (
                          <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                        )
                      ) : null}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              className="border-b border-[var(--rule)] last:border-b-0 hover:bg-[var(--paper)]/55 transition-colors duration-150"
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={cn(
                    "px-4 py-3 text-[14px] text-[var(--ink)] align-middle",
                    col.align === "right" && "text-right tabular-nums",
                    col.className
                  )}
                >
                  {col.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

