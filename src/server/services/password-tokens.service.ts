import "server-only";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type { Prisma, Role } from "@prisma/client";
import { db } from "@/server/db";
import { recordAuditLog } from "@/server/audit";
import { clearLoginAttempts } from "@/server/rate-limit";
import { sendMail } from "@/server/email/mailer";
import { buildPasswordResetEmail } from "@/server/email/templates/password-reset";
import {
  INVITE_TOKEN_TTL_DAYS,
  RESET_TOKEN_TTL_MINUTES,
} from "@/lib/constants";

export type TokenPurpose = "INVITE" | "RESET";

export const FORGOT_PASSWORD_CONFIRMATION =
  "If an active account exists for that email, a password reset link has been sent. It expires in 30 minutes.";

export function hashPasswordToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function buildSetPasswordUrl(rawToken: string): string {
  const appUrl = (process.env.APP_URL?.trim() || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
  return `${appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
}

export async function issuePasswordToken(
  params: {
    userId: string;
    purpose: TokenPurpose;
    now?: Date;
  },
  tx?: Prisma.TransactionClient
): Promise<{ rawToken: string; expiresAt: Date }> {
  const client = tx ?? db;
  const now = params.now ?? new Date();
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashPasswordToken(rawToken);

  const ttlMs =
    params.purpose === "INVITE"
      ? INVITE_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000
      : RESET_TOKEN_TTL_MINUTES * 60 * 1000;
  const expiresAt = new Date(now.getTime() + ttlMs);

  // Invalidate any previous unused tokens of the same purpose for this user
  await client.passwordToken.updateMany({
    where: {
      userId: params.userId,
      purpose: params.purpose,
      usedAt: null,
    },
    data: {
      usedAt: now,
    },
  });

  await client.passwordToken.create({
    data: {
      userId: params.userId,
      tokenHash,
      purpose: params.purpose,
      expiresAt,
    },
  });

  return { rawToken, expiresAt };
}

export async function verifyPasswordToken(
  rawToken: string,
  now: Date = new Date()
): Promise<
  | {
      valid: true;
      purpose: TokenPurpose;
      user: { id: string; name: string; email: string; role: Role };
    }
  | { valid: false; reason: "missing" | "invalid" | "used" | "expired" | "inactive" }
> {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    return { valid: false, reason: "missing" };
  }

  const tokenHash = hashPasswordToken(trimmed);
  const record = await db.passwordToken.findUnique({
    where: { tokenHash },
  });

  if (!record) {
    return { valid: false, reason: "invalid" };
  }

  if (record.usedAt !== null) {
    return { valid: false, reason: "used" };
  }

  if (record.expiresAt.getTime() <= now.getTime()) {
    return { valid: false, reason: "expired" };
  }

  const user = await db.user.findUnique({
    where: { id: record.userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
    },
  });

  if (!user || !user.isActive) {
    return { valid: false, reason: "inactive" };
  }

  return {
    valid: true,
    purpose: record.purpose as TokenPurpose,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  };
}

export async function consumePasswordTokenAndSetPassword(params: {
  rawToken: string;
  password: string;
  now?: Date;
}): Promise<
  | { ok: true; user: { id: string; email: string; role: Role } }
  | { ok: false; error: string }
> {
  const now = params.now ?? new Date();
  const tokenHash = hashPasswordToken(params.rawToken.trim());

  const result = await db.$transaction(async (tx) => {
    const record = await tx.passwordToken.findUnique({
      where: { tokenHash },
    });

    if (!record || record.usedAt !== null || record.expiresAt.getTime() <= now.getTime()) {
      return {
        ok: false as const,
        error: "This link has expired or has already been used.",
      };
    }

    const user = await tx.user.findUnique({
      where: { id: record.userId },
      select: { id: true, email: true, role: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return {
        ok: false as const,
        error: "This account is inactive and cannot set a password.",
      };
    }

    const passwordHash = await bcrypt.hash(params.password, 10);

    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    // Mark all unused tokens for this user as consumed
    await tx.passwordToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: now },
    });

    await recordAuditLog(
      {
        actorId: user.id,
        action: "PASSWORD_RESET",
        entity: "User",
        entityId: user.id,
        meta: { purpose: record.purpose },
      },
      tx
    );

    return {
      ok: true as const,
      user: { id: user.id, email: user.email, role: user.role },
    };
  });

  if (result.ok) {
    await clearLoginAttempts(result.user.email);
  }

  return result;
}

export async function requestPasswordReset(email: string): Promise<{
  message: string;
}> {
  const normalized = email.trim().toLowerCase();
  const user = await db.user.findUnique({
    where: { email: normalized },
    select: { id: true, name: true, email: true, isActive: true },
  });

  if (user && user.isActive) {
    const { rawToken } = await issuePasswordToken({
      userId: user.id,
      purpose: "RESET",
    });

    const resetUrl = buildSetPasswordUrl(rawToken);
    try {
      await sendMail(
        buildPasswordResetEmail({
          to: user.email,
          recipientName: user.name,
          resetUrl,
        })
      );
    } catch (err) {
      console.error("[mailer] Failed to send reset email:", err);
    }
  }

  return { message: FORGOT_PASSWORD_CONFIRMATION };
}

