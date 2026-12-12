"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  forgotPasswordAction,
  type ForgotPasswordState,
} from "@/actions/auth.actions";
import { Button, Input } from "@/components/ui";

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState<
    ForgotPasswordState,
    FormData
  >(forgotPasswordAction, {});

  return (
    <div className="flex flex-col gap-5">
      {state.message ? (
        <div className="border border-[var(--rule)] bg-[var(--paper)] px-4 py-3 text-[14px] text-[var(--ink)]">
          {state.message}
        </div>
      ) : (
        <form action={formAction} className="flex flex-col gap-5" noValidate>
          <Input
            name="email"
            type="email"
            label="College email"
            variant="ruled"
            autoComplete="email"
            placeholder="name@mvjce.edu.in"
            required
          />
          {state.error && (
            <p role="alert" className="text-[14px] text-[var(--redpen)] m-0">
              {state.error}
            </p>
          )}
          <div className="pt-2">
            <Button type="submit" disabled={pending} className="w-full">
              {pending ? "Sending..." : "Send reset link"}
            </Button>
          </div>
        </form>
      )}

      <div>
        <Link
          href="/login"
          className="text-[14px] text-[var(--graphite)] hover:text-[var(--ink)] no-underline hover:underline"
        >
          Back to sign in
        </Link>
      </div>
    </div>
  );
}

