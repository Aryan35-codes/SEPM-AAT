"use client";

import { cn } from "@/lib/utils";

export interface TabItem {
  id: string;
  label: string;
}

export function Tabs({
  items,
  activeId,
  onChange,
}: {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
}) {
  return (
    <div
      role="tablist"
      className="flex items-center gap-6 border-b border-[var(--rule)]"
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              "pb-2.5 text-[14px] font-semibold bg-transparent border-0 border-b-2 -mb-px cursor-pointer transition-colors duration-150",
              active
                ? "border-[var(--ink)] text-[var(--ink)]"
                : "border-transparent text-[var(--graphite)] hover:text-[var(--ink)]"
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

