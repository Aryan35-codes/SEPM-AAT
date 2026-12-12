import "server-only";
import { db } from "./db";
import { LOGIN_LOCKOUT_MINUTES, LOGIN_MAX_ATTEMPTS } from "@/lib/constants";

const WINDOW_MS = LOGIN_LOCKOUT_MINUTES * 60 * 1000;

export async function checkLoginRateLimit(
  email: string,
  now: Date = new Date()
): Promise<{ allowed: boolean; lockedUntil: Date | null }> {
  const key = email.trim().toLowerCase();
  const record = await db.loginAttempt.findUnique({
    where: { email: key },
  });

  if (!record) {
    return { allowed: true, lockedUntil: null };
  }

  if (record.lockedUntil && now.getTime() < record.lockedUntil.getTime()) {
    return { allowed: false, lockedUntil: record.lockedUntil };
  }

  if (now.getTime() - record.windowStartAt.getTime() > WINDOW_MS) {
    await db.loginAttempt.deleteMany({ where: { email: key } });
    return { allowed: true, lockedUntil: null };
  }

  return { allowed: true, lockedUntil: null };
}

export async function recordFailedLogin(
  email: string,
  now: Date = new Date()
): Promise<{ lockedUntil: Date | null }> {
  const key = email.trim().toLowerCase();
  const existing = await db.loginAttempt.findUnique({
    where: { email: key },
  });

  if (!existing || now.getTime() - existing.windowStartAt.getTime() > WINDOW_MS) {
    await db.loginAttempt.upsert({
      where: { email: key },
      create: {
        email: key,
        count: 1,
        windowStartAt: now,
        lockedUntil: null,
      },
      update: {
        count: 1,
        windowStartAt: now,
        lockedUntil: null,
      },
    });
    return { lockedUntil: null };
  }

  const nextCount = existing.count + 1;
  const lockedUntil =
    nextCount >= LOGIN_MAX_ATTEMPTS
      ? new Date(now.getTime() + WINDOW_MS)
      : null;

  await db.loginAttempt.update({
    where: { email: key },
    data: {
      count: nextCount,
      lockedUntil,
    },
  });

  return { lockedUntil };
}

export async function clearLoginAttempts(email: string): Promise<void> {
  await db.loginAttempt.deleteMany({
    where: { email: email.trim().toLowerCase() },
  });
}
