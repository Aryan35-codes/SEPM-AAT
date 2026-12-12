"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/server/auth";
import { db } from "@/server/db";
import { checkLoginRateLimit } from "@/server/rate-limit";
import {
  consumePasswordTokenAndSetPassword,
  requestPasswordReset,
} from "@/server/services/password-tokens.service";
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
} from "@/lib/validation/auth";
import { formatIST } from "@/lib/dates";
import { LOGIN_LOCKOUT_MINUTES, SUPPORT_EMAIL } from "@/lib/constants";
import { roleHomePath } from "@/lib/utils";

export interface LoginActionState {
  error?: string;
}

export async function loginAction(
  _prevState: LoginActionState,
  formData: FormData
): Promise<LoginActionState> {
  const raw = {
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  };

  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Enter your email and password.",
    };
  }

  const email = parsed.data.email.toLowerCase();

  try {
    await signIn("credentials", {
      email,
      password: parsed.data.password,
      redirect: false,
    });
  } catch (error) {
    if (error instanceof CredentialsSignin) {
      if (error.code === "inactive") {
        return {
          error: `This account is inactive. Contact ${SUPPORT_EMAIL}.`,
        };
      }
      if (error.code === "rate_limited") {
        const rate = await checkLoginRateLimit(email);
        if (rate.lockedUntil) {
          return {
            error: `Too many failed sign-in attempts. Try again after ${formatIST(rate.lockedUntil)}.`,
          };
        }
        return {
          error: `Too many failed sign-in attempts. Try again in ${LOGIN_LOCKOUT_MINUTES} minutes.`,
        };
      }
      return {
        error: "Email or password did not match.",
      };
    }
    if (error instanceof AuthError) {
      return {
        error: "Email or password did not match.",
      };
    }
    throw error;
  }

  const user = await db.user.findUnique({
    where: { email },
    select: { role: true },
  });

  redirect(user ? roleHomePath(user.role) : "/");
}

export async function logoutAction(): Promise<void> {
  await signOut({ redirectTo: "/login" });
}

export interface ForgotPasswordState {
  message?: string;
  error?: string;
}

export async function forgotPasswordAction(
  _prevState: ForgotPasswordState,
  formData: FormData
): Promise<ForgotPasswordState> {
  const parsed = forgotPasswordSchema.safeParse({
    email: String(formData.get("email") ?? ""),
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Enter a valid email address.",
    };
  }

  const { message } = await requestPasswordReset(parsed.data.email);
  return { message };
}

export interface ResetPasswordState {
  error?: string;
}

export async function resetPasswordAction(
  _prevState: ResetPasswordState,
  formData: FormData
): Promise<ResetPasswordState> {
  const parsed = resetPasswordSchema.safeParse({
    token: String(formData.get("token") ?? ""),
    password: String(formData.get("password") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Check your password fields.",
    };
  }

  const res = await consumePasswordTokenAndSetPassword({
    rawToken: parsed.data.token,
    password: parsed.data.password,
  });

  if (!res.ok) {
    return { error: res.error };
  }

  await signIn("credentials", {
    email: res.user.email,
    password: parsed.data.password,
    redirect: false,
  });

  redirect(roleHomePath(res.user.role));
}
