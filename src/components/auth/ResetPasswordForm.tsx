"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import {
  resetPasswordAction,
  type ResetPasswordState,
} from "@/actions/auth.actions";
import { Button, Input } from "@/components/ui";

export function ResetPasswordForm({
  token,
  submitLabel,
}: {
  token: string;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState<
    ResetPasswordState,
    FormData
  >(resetPasswordAction, {});
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="token" value={token} />

      <div className="relative">
        <Input
          name="password"
          type={showPassword ? "text" : "password"}
          label="New password"
          variant="ruled"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          minLength={8}
          required
          className="pr-10"
        />
        <button
          type="button"
          onClick={() => setShowPassword((prev) => !prev)}
          aria-label={showPassword ? "Hide password" : "Show password"}
          className="absolute right-0 bottom-2 p-1 text-[var(--graphite)] hover:text-[var(--ink)] bg-transparent border-0 cursor-pointer"
        >
          {showPassword ? (
            <EyeOff className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Eye className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>

      <Input
        name="confirmPassword"
        type={showPassword ? "text" : "password"}
        label="Confirm password"
        variant="ruled"
        autoComplete="new-password"
        placeholder="Re-enter password"
        minLength={8}
        required
      />

      {state.error && (
        <p role="alert" className="text-[14px] text-[var(--redpen)] m-0">
          {state.error}
        </p>
      )}

      <div className="pt-2">
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Saving..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}

