import "server-only";
import { db } from "./db";
import type { Actor } from "./permissions";

/**
 * Resolves an active Actor from a user ID using the database (never trusts JWT role/active flags).
 */
export async function resolveActiveActorById(
  userId: string
): Promise<{ actor: Actor | null; deactivated: boolean }> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      rollNumber: true,
      isActive: true,
    },
  });

  if (!user) {
    return { actor: null, deactivated: false };
  }

  if (!user.isActive) {
    return { actor: null, deactivated: true };
  }

  return {
    actor: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      rollNumber: user.rollNumber,
    },
    deactivated: false,
  };
}

