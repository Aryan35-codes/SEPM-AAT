import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

export interface AuditEntryInput {
  actorId: string;
  action: string;
  entity: string;
  entityId: string;
  meta?: Prisma.InputJsonValue;
}

export async function recordAuditLog(
  input: AuditEntryInput,
  tx?: Prisma.TransactionClient
) {
  const client = tx ?? db;
  return client.auditLog.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId,
      meta: input.meta,
    },
  });
}

