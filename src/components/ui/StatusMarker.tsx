import { cn } from "@/lib/utils";

export type StatusKind =
  | "pending"
  | "submitted"
  | "late"
  | "missing"
  | "graded"
  | "draft"
  | "published"
  | "closed"
  | "open"
  | "late_window"
  | "on_time"
  | "not_yet_due"
  | "active"
  | "invited"
  | "inactive";

const LABELS: Record<StatusKind, string> = {
  pending: "Pending",
  submitted: "Submitted",
  late: "Late",
  missing: "Missing",
  graded: "Graded",
  draft: "Draft",
  published: "Published",
  closed: "Closed",
  open: "Open",
  late_window: "Late window",
  on_time: "On time",
  not_yet_due: "Not yet due",
  active: "Active",
  invited: "Invited",
  inactive: "Inactive",
};

export function StatusMarker({
  status,
  className,
}: {
  status: StatusKind;
  className?: string;
}) {
  if (status === "missing") {
    return (
      <span
        className={cn(
          "relative inline-flex flex-col text-[14px] font-semibold text-[var(--redpen)]",
          className
        )}
      >
        <span>{LABELS[status]}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 64 6"
          className="w-full h-[5px] -mt-0.5 overflow-visible"
          preserveAspectRatio="none"
        >
          <path
            d="M1 4.2 Q 18 1.4, 34 3.6 T 63 2.8"
            fill="none"
            stroke="var(--redpen)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }

  if (status === "graded") {
    return (
      <span
        className={cn(
          "inline-flex items-center px-2 py-0.5 rounded-[4px] bg-[var(--ink)] text-white text-[13px] font-semibold",
          className
        )}
      >
        {LABELS[status]}
      </span>
    );
  }

  const isRed = status === "late" || status === "late_window";
  const isInk =
    status === "submitted" ||
    status === "published" ||
    status === "active" ||
    status === "open" ||
    status === "on_time";

  const colorClass = isRed
    ? "text-[var(--redpen)] font-semibold"
    : isInk
      ? "text-[var(--ink)] font-semibold"
      : "text-[var(--graphite)] font-normal";

  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[14px]", colorClass, className)}>
      <span
        aria-hidden="true"
        className={cn(
          "inline-block w-1.5 h-1.5 rounded-full",
          isRed
            ? "bg-[var(--redpen)]"
            : isInk
              ? "bg-[var(--ink)]"
              : "bg-[var(--graphite)]"
        )}
      />
      {LABELS[status]}
    </span>
  );
}
