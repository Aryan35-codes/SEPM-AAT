import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "border border-[var(--rule)] bg-[var(--sheet)] px-6 py-8 text-left",
        className
      )}
    >
      <p className="text-[16px] font-semibold text-[var(--ink)] m-0">{title}</p>
      <p className="text-[14px] text-[var(--graphite)] mt-1 mb-0 max-w-[540px]">
        {description}
      </p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

