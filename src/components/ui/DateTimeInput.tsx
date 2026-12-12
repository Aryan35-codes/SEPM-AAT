import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface DateTimeInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: string;
  error?: string;
  hint?: string;
}

export const DateTimeInput = forwardRef<HTMLInputElement, DateTimeInputProps>(
  function DateTimeInput(
    { label, error, hint = "Asia/Kolkata (IST)", id, className, ...props },
    ref
  ) {
    const inputId = id ?? props.name;
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="text-[14px] font-semibold text-[var(--ink)]"
          >
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          type="datetime-local"
          aria-invalid={Boolean(error)}
          className={cn(
            "w-full h-10 bg-[var(--sheet)] border border-[var(--rule)] rounded-[4px] px-3 text-[16px] text-[var(--ink)] tabular-nums focus:border-[var(--ink)]",
            error && "border-[var(--redpen)]",
            className
          )}
          {...props}
        />
        {error ? (
          <p className="text-[14px] text-[var(--redpen)]">{error}</p>
        ) : hint ? (
          <p className="text-[14px] text-[var(--graphite)]">{hint}</p>
        ) : null}
      </div>
    );
  }
);

