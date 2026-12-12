import { APP_TIMEZONE } from "./constants";

/**
 * Formats a UTC Date in Asia/Kolkata as "15 Dec 2026, 11:59 pm IST".
 */
export function formatIST(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(d);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const day = get("day");
  const month = get("month");
  const year = get("year");
  const rawHour = get("hour");
  const hour = rawHour === "0" ? "12" : rawHour;
  const minute = get("minute");
  const dayPeriod = get("dayPeriod").toLowerCase();

  return `${day} ${month} ${year}, ${hour}:${minute} ${dayPeriod} IST`;
}

/**
 * Formats relative deadline distance such as "Due in 2 days", "Due in 3 hours",
 * or "Closed 1 day ago".
 */
export function formatRelativeDeadline(
  target: Date | string,
  now: Date = new Date(),
  closedMode = false
): string {
  const d = typeof target === "string" ? new Date(target) : target;
  const diffMs = d.getTime() - now.getTime();
  const absMs = Math.abs(diffMs);

  const minutes = Math.max(1, Math.round(absMs / 60000));
  const hours = Math.round(absMs / (60 * 60 * 1000));
  const days = Math.round(absMs / (24 * 60 * 60 * 1000));

  let unitText: string;
  if (absMs < 60 * 60 * 1000) {
    unitText = `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  } else if (absMs < 24 * 60 * 60 * 1000) {
    unitText = `${hours} ${hours === 1 ? "hour" : "hours"}`;
  } else {
    unitText = `${days} ${days === 1 ? "day" : "days"}`;
  }

  if (diffMs > 0) {
    return `Due in ${unitText}`;
  }
  return closedMode ? `Closed ${unitText} ago` : `Due ${unitText} ago`;
}

/**
 * Formats a UTC Date for an HTML datetime-local input in Asia/Kolkata (YYYY-MM-DDTHH:mm).
 */
export function toISTInputValue(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

/**
 * Parses an IST datetime string ("YYYY-MM-DDTHH:mm") into a UTC Date.
 * Example: "2026-12-15T23:59" -> 2026-12-15T18:29:00.000Z.
 */
export function parseISTInput(value: string): Date {
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(
    trimmed
  );
  if (!match) {
    throw new Error("Invalid IST date-time format.");
  }
  const [, y, m, d, hh, mm, ss = "00"] = match;
  // Asia/Kolkata is fixed UTC+05:30 with no daylight saving time.
  const iso = `${y}-${m}-${d}T${hh}:${mm}:${ss}+05:30`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Invalid IST date-time value.");
  }
  return parsed;
}
