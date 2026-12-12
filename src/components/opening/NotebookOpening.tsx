"use client";

import Image from "next/image";
import Link from "next/link";
import { useActionState, useEffect, useLayoutEffect, useRef } from "react";
import { loginAction, type LoginActionState } from "@/actions/auth.actions";
import { Button, Input } from "@/components/ui";
import { INSTITUTION_NAME, SUPPORT_EMAIL } from "@/lib/constants";

const SESSION_KEY = "classbook_opening_played";
const RULE_COUNT = 11;

function LogoFrameSvg({
  half,
}: {
  half: "left" | "right";
}) {
  return (
    <svg
      viewBox="0 0 200 200"
      aria-hidden="true"
      className="w-full h-full"
      style={{
        clipPath:
          half === "left" ? "inset(0 50% 0 0)" : "inset(0 0 0 50%)",
      }}
    >
      <circle
        cx="100"
        cy="100"
        r="80"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="14"
        transform="rotate(-90 100 100)"
        className="opening-ring"
      />
      <path
        d="M45 158 L100 20 L155 158"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="14"
        strokeLinejoin="round"
        className="opening-legs"
      />
    </svg>
  );
}

export function NotebookOpening({
  inactiveNotice = false,
}: {
  inactiveNotice?: boolean;
}) {
  const [state, formAction, pending] = useActionState<LoginActionState, FormData>(
    loginAction,
    {}
  );
  const rootRef = useRef<HTMLElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const alreadyPlayed = window.sessionStorage.getItem(SESSION_KEY) === "1";

    if (reduced || alreadyPlayed) {
      root.dataset.opening = "done";
      return;
    }

    root.dataset.opening = "playing";
    window.sessionStorage.setItem(SESSION_KEY, "1");
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || root.dataset.opening !== "playing") {
      emailRef.current?.focus();
      return;
    }

    const finish = () => {
      root.dataset.opening = "done";
      window.requestAnimationFrame(() => {
        emailRef.current?.focus();
      });
    };

    const timer = window.setTimeout(finish, 2450);

    const skip = () => {
      window.clearTimeout(timer);
      finish();
    };

    window.addEventListener("pointerdown", skip, { once: true });
    window.addEventListener("keydown", skip, { once: true });

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", skip);
      window.removeEventListener("keydown", skip);
    };
  }, []);

  return (
    <main
      ref={rootRef}
      data-opening="done"
      style={{ ["--margin-x" as string]: "clamp(48px, 16vw, 240px)" }}
      className="relative min-h-screen w-full overflow-hidden bg-[var(--sheet)]"
    >
      <style>{`
        @keyframes drawRing {
          from { stroke-dashoffset: 503; }
          to { stroke-dashoffset: 0; }
        }
        @keyframes drawLegs {
          from { stroke-dashoffset: 300; }
          to { stroke-dashoffset: 0; }
        }
        @keyframes drawCrossbar {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
        @keyframes splitLeft {
          from { transform: translateX(0) rotate(0deg); opacity: 1; }
          to { transform: translateX(-110px) rotate(-10deg); opacity: 0; }
        }
        @keyframes splitRight {
          from { transform: translateX(0) rotate(0deg); opacity: 1; }
          to { transform: translateX(110px) rotate(10deg); opacity: 0; }
        }
        @keyframes crossbarToMargin {
          0% {
            left: 50%;
            top: calc(50% + 12px);
            width: 70.4px;
            height: 8px;
            transform: translate(-50%, -50%) rotate(0deg);
          }
          100% {
            left: var(--margin-x);
            top: 50%;
            width: 100vh;
            height: 1.5px;
            transform: translate(-50%, -50%) rotate(90deg);
          }
        }
        @keyframes drawRuleLine {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
        @keyframes fadeLoginForm {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        [data-opening="done"] .opening-logo-stage {
          display: none;
        }
        [data-opening="done"] .opening-crossbar {
          left: var(--margin-x);
          top: 0;
          bottom: 0;
          width: 1.5px;
          height: 100%;
          transform: translateX(-50%);
        }
        [data-opening="done"] .opening-crossbar-fill {
          transform: scaleX(1);
        }
        [data-opening="done"] .opening-rule-line {
          transform: scaleX(1);
        }
        [data-opening="done"] .opening-form {
          opacity: 1;
        }

        [data-opening="playing"] .opening-ring {
          stroke-dasharray: 503;
          stroke-dashoffset: 503;
          animation: drawRing 420ms ease-out 0ms forwards;
        }
        [data-opening="playing"] .opening-legs {
          stroke-dasharray: 300;
          stroke-dashoffset: 300;
          animation: drawLegs 350ms ease-out 350ms forwards;
        }
        [data-opening="playing"] .opening-half-left {
          animation: splitLeft 600ms ease-out 1100ms forwards;
        }
        [data-opening="playing"] .opening-half-right {
          animation: splitRight 600ms ease-out 1100ms forwards;
        }
        [data-opening="playing"] .opening-crossbar {
          left: 50%;
          top: calc(50% + 12px);
          width: 70.4px;
          height: 8px;
          transform: translate(-50%, -50%) rotate(0deg);
          animation: crossbarToMargin 600ms ease-in-out 1250ms forwards;
        }
        [data-opening="playing"] .opening-crossbar-fill {
          transform: scaleX(0);
          transform-origin: center;
          animation: drawCrossbar 300ms ease-out 600ms forwards;
        }
        [data-opening="playing"] .opening-rule-line {
          transform: scaleX(0);
          transform-origin: left center;
          animation: drawRuleLine 100ms ease-out forwards;
        }
        [data-opening="playing"] .opening-form {
          opacity: 0;
          animation: fadeLoginForm 400ms ease-out 2050ms forwards;
        }
      `}</style>

      {/* Center logo halves (split apart at 1100-1700ms) */}
      <div
        aria-hidden="true"
        className="opening-logo-stage pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[160px] h-[160px] z-20"
      >
        <div className="opening-half-left absolute inset-0">
          <LogoFrameSvg half="left" />
        </div>
        <div className="opening-half-right absolute inset-0">
          <LogoFrameSvg half="right" />
        </div>
      </div>

      {/* Red crossbar -> rotates, thins, stretches, and lands at --margin-x */}
      <div
        aria-hidden="true"
        className="opening-crossbar pointer-events-none fixed z-20"
      >
        <span className="opening-crossbar-fill block w-full h-full bg-[var(--redpen)]" />
      </div>

      {/* Blue ruled lines drawing left-to-right from the margin line */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0"
        style={{ left: "var(--margin-x)" }}
      >
        {Array.from({ length: RULE_COUNT }).map((_, i) => (
          <div
            key={i}
            className="opening-rule-line absolute left-0 right-0 h-[1px] bg-[var(--rule)]"
            style={{
              top: `${128 + i * 56}px`,
              animationDelay: `${1700 + i * 30}ms`,
            }}
          />
        ))}
      </div>

      {/* Login form */}
      <div
        className="opening-form relative z-10 mr-8 pt-[148px] max-w-[380px]"
        style={{ marginLeft: "calc(var(--margin-x) + 40px)" }}
      >
        <div className="mb-6">
          <Image src="/logo.svg" alt="" width={32} height={32} unoptimized />
          <h1 className="text-[28px] font-bold text-[var(--ink)] mt-3 mb-0">
            Sign in
          </h1>
        </div>

        <form action={formAction} className="flex flex-col gap-5" noValidate>
          <Input
            ref={emailRef}
            name="email"
            type="email"
            label="College email"
            variant="ruled"
            autoComplete="email"
            placeholder="name@mvjce.edu.in"
            required
          />
          <Input
            name="password"
            type="password"
            label="Password"
            variant="ruled"
            autoComplete="current-password"
            placeholder="Enter password"
            required
          />

          {state.error ? (
            <p role="alert" className="text-[14px] text-[var(--redpen)] m-0">
              {state.error}
            </p>
          ) : inactiveNotice ? (
            <p role="alert" className="text-[14px] text-[var(--redpen)] m-0">
              This account is inactive. Contact {SUPPORT_EMAIL}.
            </p>
          ) : null}

          <div className="pt-2">
            <Button type="submit" disabled={pending} className="w-full">
              {pending ? "Signing in..." : "Sign in"}
            </Button>
          </div>
        </form>

        <div className="mt-4">
          <Link
            href="/forgot-password"
            className="text-[14px] text-[var(--graphite)] hover:text-[var(--ink)] no-underline hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        <p className="mt-6 text-[14px] text-[var(--graphite)] mb-0">
          {INSTITUTION_NAME}
        </p>
      </div>
    </main>
  );
}
