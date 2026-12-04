import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/session";
import { processDueNotifications } from "@/lib/notification-engine";

export const dynamic = "force-dynamic";

async function runCron(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization") || "";
  const isCronAuthorized = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);
  const isAdmin = Boolean(getAdminSession(req));

  // Fail closed: without CRON_SECRET only a signed-in admin can trigger a run
  if (!isCronAuthorized && !isAdmin) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  // Runs the consent-checked engine: every due message is re-validated right before it is sent
  const summary = await processDueNotifications();
  return NextResponse.json({ success: true, summary, ranAt: new Date().toISOString() });
}

export async function GET(req: NextRequest) {
  return runCron(req);
}

export async function POST(req: NextRequest) {
  return runCron(req);
}

