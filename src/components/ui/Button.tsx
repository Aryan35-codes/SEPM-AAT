import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "quiet";
export type ButtonSize = "sm" | "md";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--ink)] text-white border border-[var(--ink)] hover:opacity-92 disabled:opacity-50",
  secondary:
    "bg-[var(--sheet)] text-[var(--ink)] border border-[var(--rule)] hover:border-[var(--ink)] disabled:opacity-50",
  quiet:
    "bg-transparent text-[var(--ink)] border border-transparent hover:bg-[var(--paper)] disabled:opacity-50",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[14px]",
  md: "h-10 px-4 text-[14px]",
};

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-[4px] font-semibold transition-colors duration-150 ease-out cursor-pointer disabled:cursor-not-allowed whitespace-nowrap",
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      {...props}
    />
  );
}

