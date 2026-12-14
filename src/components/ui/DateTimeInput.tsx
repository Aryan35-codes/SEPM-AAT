"use client";

import {
  forwardRef,
  useImperativeHandle,
  useRef,
  type InputHTMLAttributes,
} from "react";
import { Clock } from "lucide-react";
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
    const localRef = useRef<HTMLInputElement>(null);

    useImperativeHandle(ref, () => localRef.current as HTMLInputElement);

    const openPicker = () => {
      const el = localRef.current;
      if (!el || el.disabled) return;
      el.focus();
      if (typeof el.showPicker === "function") {
        try {
          el.showPicker();
        } catch {
          // Fallback to focus when browser blocks programmatic picker
        }
      }
    };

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
        <div className="relative flex items-center">
          <input
            ref={localRef}
            id={inputId}
            type="datetime-local"
            aria-invalid={Boolean(error)}
            className={cn(
              "w-full h-10 bg-[var(--sheet)] border border-[var(--rule)] rounded-[4px] pl-3 pr-10 text-[16px] text-[var(--ink)] tabular-nums focus:border-[var(--ink)]",
              error && "border-[var(--redpen)]",
              className
            )}
            {...props}
          />
          <button
            type="button"
            onClick={openPicker}
            disabled={props.disabled}
            aria-label="Open date and time picker"
            title="Pick date and time"
            className="absolute right-1.5 inline-flex items-center justify-center w-7 h-7 rounded-[4px] text-[var(--graphite)] hover:text-[var(--ink)] hover:bg-[var(--paper)] bg-transparent border-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Clock className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        {error ? (
          <p className="text-[14px] text-[var(--redpen)]">{error}</p>
        ) : hint ? (
          <p className="text-[14px] text-[var(--graphite)]">{hint}</p>
        ) : null}
      </div>
    );
  }
);
