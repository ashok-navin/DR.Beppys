import { NextRequest, NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/session";
import { rateLimitAsync } from "@/lib/rate-limit";
import { channelAvailability, recordConsent, removePushSubscription, savePushSubscription } from "@/lib/notification-engine";
import { isValidPushSubscription } from "@/lib/notification-channels";

export const dynamic = "force-dynamic";

/**
 * Saves this device's Web Push subscription after the customer clicked "Turn on" and the browser
 * granted permission. Only real subscriptions (https endpoint + keys) are accepted; the click is
 * recorded as browser-notification consent.
 * Body: { subscription: PushSubscriptionJSON, consent: true }
 */
export async function POST(req: NextRequest) {
  const session = getCustomerSession(req);
  if (!session) return NextResponse.json({ success: false, error: "Sign in to turn on notifications" }, { status: 401 });
  const limited = await rateLimitAsync(req, "push-subscribe", 10, 60 * 60_000, session.sub);
  if (limited) return limited;
  try {
    const body = (await req.json()) as { subscription?: unknown; consent?: unknown };
    if (body.consent !== true) return NextResponse.json({ success: false, error: "Consent is required" }, { status: 400 });
    if (!isValidPushSubscription(body.subscription)) {
      return NextResponse.json({ success: false, error: "This browser did not provide a push subscription" }, { status: 400 });
    }
    if (!(await channelAvailability()).browser_push) {
      return NextResponse.json({ success: false, error: "Browser notifications aren't available yet." }, { status: 409 });
    }
    await savePushSubscription(session.sub, body.subscription, req.headers.get("user-agent") || undefined);
    await recordConsent({ customerId: session.sub, channel: "browser_push", status: "granted", source: "browser_prompt" });
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : "Could not save" }, { status: 503 });
  }
}

/** Removes this device (the customer turned notifications off in the browser). Body: { endpoint } */
export async function DELETE(req: NextRequest) {
  const session = getCustomerSession(req);
  if (!session) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  try {
    const body = (await req.json().catch(() => ({}))) as { endpoint?: unknown };
    if (typeof body.endpoint === "string" && body.endpoint) await removePushSubscription(session.sub, body.endpoint);
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false }, { status: 503 });
  }
}
