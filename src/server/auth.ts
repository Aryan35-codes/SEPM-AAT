import "server-only";
import { cache } from "react";
import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import type { Role } from "@prisma/client";
import { db } from "./db";
import { authConfig } from "./auth.config";
import { loginSchema } from "@/lib/validation/auth";
import {
  checkLoginRateLimit,
  clearLoginAttempts,
  recordFailedLogin,
} from "./rate-limit";
import { requireRole, type Actor } from "./permissions";
import { resolveActiveActorById } from "./session-check";

export { resolveActiveActorById };

class InactiveAccountError extends CredentialsSignin {
  code = "inactive";
}

class RateLimitedError extends CredentialsSignin {
  code = "rate_limited";
}

class InvalidCredentialsError extends CredentialsSignin {
  code = "invalid";
}

export class UnauthorizedError extends Error {
  constructor(message = "Your session is no longer valid. Please sign in again.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(rawCredentials) {
        const parsed = loginSchema.safeParse(rawCredentials);
        if (!parsed.success) {
          throw new InvalidCredentialsError();
        }

        const email = parsed.data.email.toLowerCase();
        const rate = await checkLoginRateLimit(email);
        if (!rate.allowed) {
          throw new RateLimitedError();
        }

        const user = await db.user.findUnique({
          where: { email },
          select: {
            id: true,
            name: true,
            email: true,
            passwordHash: true,
            role: true,
            rollNumber: true,
            isActive: true,
          },
        });

        if (!user) {
          await recordFailedLogin(email);
          throw new InvalidCredentialsError();
        }

        if (!user.isActive) {
          throw new InactiveAccountError();
        }

        if (!user.passwordHash) {
          await recordFailedLogin(email);
          throw new InvalidCredentialsError();
        }

        const valid = await bcrypt.compare(
          parsed.data.password,
          user.passwordHash
        );
        if (!valid) {
          const result = await recordFailedLogin(email);
          if (result.lockedUntil) {
            throw new RateLimitedError();
          }
          throw new InvalidCredentialsError();
        }

        await clearLoginAttempts(email);

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          rollNumber: user.rollNumber,
        };
      },
    }),
  ],
});

/**
 * Per-request cached session lookup that re-verifies isActive and role from the DB.
 */
export const getSessionResolution = cache(
  async (): Promise<{ actor: Actor | null; deactivated: boolean }> => {
    const session = await auth();
    if (!session?.user?.id) {
      return { actor: null, deactivated: false };
    }
    return resolveActiveActorById(session.user.id);
  }
);

export const getCurrentActor = cache(async (): Promise<Actor | null> => {
  const res = await getSessionResolution();
  return res.actor;
});

export async function requireActor(allowed?: Role[]): Promise<Actor> {
  const actor = await getCurrentActor();
  if (!actor) {
    throw new UnauthorizedError();
  }
  if (allowed) {
    return requireRole(actor, allowed);
  }
  return actor;
}
