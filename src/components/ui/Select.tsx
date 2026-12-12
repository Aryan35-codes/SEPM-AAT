import { forwardRef, type SelectHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  hint?: string;
  options: SelectOption[];
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  function Select({ label, error, hint, options, id, className, ...props }, ref) {
    const selectId = id ?? props.name;
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label
            htmlFor={selectId}
            className="text-[14px] font-semibold text-[var(--ink)]"
          >
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={selectId}
          aria-invalid={Boolean(error)}
          className={cn(
            "w-full h-10 bg-[var(--sheet)] border border-[var(--rule)] rounded-[4px] px-3 text-[16px] text-[var(--ink)] focus:border-[var(--ink)] transition-colors duration-150 ease-out",
            error && "border-[var(--redpen)]",
            className
          )}
          {...props}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {error ? (
          <p className="text-[14px] text-[var(--redpen)]">{error}</p>
        ) : hint ? (
          <p className="text-[14px] text-[var(--graphite)]">{hint}</p>
        ) : null}
      </div>
    );
  }
);

