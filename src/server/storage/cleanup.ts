import "server-only";
import { db } from "@/server/db";
import { getStorageDriver } from "./index";

const TEMP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export async function cleanupExpiredTempFiles(
  maxAgeMs: number = TEMP_MAX_AGE_MS
): Promise<{ deletedFiles: number; deletedRecords: number }> {
  const cutoff = new Date(Date.now() - maxAgeMs);
  const storage = getStorageDriver();

  const expiredRows = await db.file.findMany({
    where: {
      assignmentId: null,
      submissionId: null,
      createdAt: { lt: cutoff },
    },
    select: { id: true, storageKey: true },
  });

  for (const row of expiredRows) {
    await storage.delete(row.storageKey);
  }

  const deletedDb = await db.file.deleteMany({
    where: {
      id: { in: expiredRows.map((r) => r.id) },
    },
  });

  const deletedDiskOrphans = await storage.cleanupTempPrefix("tmp", maxAgeMs);

  return {
    deletedFiles: expiredRows.length + deletedDiskOrphans,
    deletedRecords: deletedDb.count,
  };
}

