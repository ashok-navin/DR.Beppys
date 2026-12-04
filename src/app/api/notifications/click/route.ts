import { NextRequest, NextResponse } from "next/server";
import { verifyPurposeToken } from "@/lib/session";
import { rateLimitAsync } from "@/lib/rate-limit";
import { recordPushClick } from "@/lib/notification-engine";

export const dynamic = "force-dynamic";

/** Records that a browser notification was clicked. Body: { aid, sig } from the push payload. */
export async function POST(req: NextRequest) {
  const limited = await rateLimitAsync(req, "push-click", 60, 10 * 60_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => ({}))) as { aid?: unknown; sig?: unknown };
  const aid = Number(body.aid);
  if (!Number.isInteger(aid) || aid <= 0 || !verifyPurposeToken("push-click", String(aid), body.sig)) {
    return NextResponse.json({ success: false }, { status: 400 });
  }
  await recordPushClick(aid).catch(() => false);
  return NextResponse.json({ success: true });
}
