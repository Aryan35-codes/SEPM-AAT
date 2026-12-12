import Image from "next/image";
import type { ReactNode } from "react";
import { INSTITUTION_NAME } from "@/lib/constants";

export function AuthSheetLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <main
      style={{ ["--margin-x" as string]: "clamp(48px, 16vw, 240px)" }}
      className="relative min-h-screen w-full overflow-hidden bg-[var(--sheet)]"
    >
      {/* Red margin line */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-y-0 w-[1.5px] bg-[var(--redpen)] -translate-x-1/2"
        style={{ left: "var(--margin-x)" }}
      />

      {/* Ruled lines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0"
        style={{ left: "var(--margin-x)" }}
      >
        {Array.from({ length: 11 }).map((_, i) => (
          <div
            key={i}
            className="absolute left-0 right-0 h-[1px] bg-[var(--rule)]"
            style={{ top: `${128 + i * 56}px` }}
          />
        ))}
      </div>

      <div
        className="relative z-10 mr-8 pt-[148px] max-w-[400px]"
        style={{ marginLeft: "calc(var(--margin-x) + 40px)" }}
      >
        <div className="mb-6">
          <Image src="/logo.svg" alt="" width={32} height={32} unoptimized />
          <h1 className="text-[28px] font-bold text-[var(--ink)] mt-3 mb-0">
            {title}
          </h1>
          {subtitle && (
            <p className="text-[15px] text-[var(--graphite)] mt-1.5 mb-0">
              {subtitle}
            </p>
          )}
        </div>

        {children}

        <p className="mt-8 text-[14px] text-[var(--graphite)] mb-0">
          {INSTITUTION_NAME}
        </p>
      </div>
    </main>
  );
}

