const REMINDER_INTERVAL_MS = 15 * 60 * 1000;
const TEMP_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

const globalForIntervals = globalThis as unknown as {
  __classbookRemindersInterval?: ReturnType<typeof setInterval>;
  __classbookTempCleanupInterval?: ReturnType<typeof setInterval>;
};

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  if (!globalForIntervals.__classbookTempCleanupInterval) {
    const runCleanup = async () => {
      try {
        const { cleanupExpiredTempFiles } = await import(
          "@/server/storage/cleanup"
        );
        await cleanupExpiredTempFiles();
      } catch (error) {
        console.error("[storage] Temp cleanup failed:", error);
      }
    };

    void runCleanup();
    globalForIntervals.__classbookTempCleanupInterval = setInterval(
      runCleanup,
      TEMP_CLEANUP_INTERVAL_MS
    );
    globalForIntervals.__classbookTempCleanupInterval.unref?.();
  }

  if (
    process.env.ENABLE_REMINDERS === "true" &&
    !globalForIntervals.__classbookRemindersInterval
  ) {
    const runReminders = async () => {
      try {
        const { runDueReminders } = await import(
          "@/server/services/reminders.service"
        );
        await runDueReminders();
      } catch (error) {
        console.error("[reminders] Scheduled run failed:", error);
      }
    };

    globalForIntervals.__classbookRemindersInterval = setInterval(
      runReminders,
      REMINDER_INTERVAL_MS
    );
    globalForIntervals.__classbookRemindersInterval.unref?.();
  }
}
