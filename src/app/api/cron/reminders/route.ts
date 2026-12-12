import { NextResponse, type NextRequest } from "next/server";
import { runDueReminders } from "@/server/services/reminders.service";

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;

  const headerSecret = req.headers.get("x-cron-secret")?.trim();
  if (headerSecret && headerSecret === secret) {
    return true;
  }

  const authHeader = req.headers.get("authorization")?.trim();
  if (authHeader === `Bearer ${secret}`) {
    return true;
  }

  return false;
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await runDueReminders();
  return NextResponse.json({ ok: true, ...summary });
}

export async function GET(req: NextRequest) {
  return POST(req);
}

