import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  variant?: "box" | "ruled";
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, variant = "box", id, className, ...props },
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
        aria-invalid={Boolean(error)}
        className={cn(
          "w-full text-[16px] text-[var(--ink)] placeholder:text-[var(--graphite)] transition-colors duration-150 ease-out",
          variant === "ruled"
            ? "bg-transparent border-0 border-b border-[var(--rule)] rounded-none px-0 py-2 focus:border-[var(--ink)] focus:outline-none"
            : "bg-[var(--sheet)] border border-[var(--rule)] rounded-[4px] px-3 h-10 focus:border-[var(--ink)]",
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
});

