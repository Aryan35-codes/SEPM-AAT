import { forwardRef, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea({ label, error, hint, id, className, ...props }, ref) {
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
        <textarea
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error)}
          className={cn(
            "w-full min-h-[112px] bg-[var(--sheet)] border border-[var(--rule)] rounded-[4px] px-3 py-2 text-[16px] text-[var(--ink)] placeholder:text-[var(--graphite)] focus:border-[var(--ink)] transition-colors duration-150 ease-out",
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

