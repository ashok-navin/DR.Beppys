import { NextRequest, NextResponse } from "next/server";
import { getCustomerSession } from "@/lib/session";
import { rateLimitAsync } from "@/lib/rate-limit";
import { getCustomerByIdFromDb } from "@/lib/customers-store";
import { activeReminderTypes, channelAvailability, getCustomerNotificationState, recordConsent, setPreference } from "@/lib/notification-engine";
import { CONSENT_TEXT, CONSENT_TEXT_VERSION, type Channel } from "@/lib/notification-rules";
import { toWhatsAppNumber } from "@/lib/notification-channels";

export const dynamic = "force-dynamic";

/** The signed-in customer's reminder consent and preferences, plus which channels the store offers. */
export async function GET(req: NextRequest) {
  const session = getCustomerSession(req);
  if (!session) return NextResponse.json({ success: false, error: "Sign in to manage notifications" }, { status: 401 });
  const [state, available, customer, activeTypes] = await Promise.all([
    getCustomerNotificationState(session.sub),
    channelAvailability(),
    getCustomerByIdFromDb(session.sub),
    activeReminderTypes(),
  ]);
  return NextResponse.json({
    success: true,
    ...state,
    available,
    activeTypes,
    hasValidMobile: Boolean(toWhatsAppNumber(customer?.phone)),
    consentText: CONSENT_TEXT,
    consentTextVersion: CONSENT_TEXT_VERSION,
  });
}

/**
 * Body: { channel: "whatsapp" | "browser_push", granted: boolean, source?: "account" | "checkout" }
 *    or { category: "cart" | "interest" | "repeat", enabled: boolean }
 * Turning a channel off is always allowed; turning one on only for a channel the store offers.
 */
export async function PUT(req: NextRequest) {
  const session = getCustomerSession(req);
  if (!session) return NextResponse.json({ success: false, error: "Sign in to manage notifications" }, { status: 401 });
  const limited = await rateLimitAsync(req, "notif-prefs", 30, 10 * 60_000, session.sub);
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid request" }, { status: 400 });
  }

  try {
    if (body.channel === "whatsapp" || body.channel === "browser_push") {
      const channel = body.channel as Channel;
      if (typeof body.granted !== "boolean") return NextResponse.json({ success: false, error: "granted must be true or false" }, { status: 400 });
      if (body.granted) {
        const available = await channelAvailability();
        if (!available[channel]) {
          return NextResponse.json({ success: false, error: "These reminders aren't available yet." }, { status: 409 });
        }
        if (channel === "browser_push") {
          // Browser consent is given together with a device subscription (POST /api/notifications/subscribe)
          return NextResponse.json({ success: false, error: "Allow notifications in your browser to turn this on." }, { status: 409 });
        }
      }
      let contact: string | null = null;
      if (channel === "whatsapp" && body.granted) {
        const customer = await getCustomerByIdFromDb(session.sub);
        contact = toWhatsAppNumber(customer?.phone);
        if (!contact) {
          return NextResponse.json({ success: false, error: "Add a valid mobile number to your account first." }, { status: 409 });
        }
      }
      await recordConsent({
        customerId: session.sub,
        channel,
        status: body.granted ? "granted" : "withdrawn",
        source: body.source === "checkout" ? "checkout" : "account",
        contact,
      });
    } else if (body.category === "cart" || body.category === "interest" || body.category === "repeat") {
      if (typeof body.enabled !== "boolean") return NextResponse.json({ success: false, error: "enabled must be true or false" }, { status: 400 });
      await setPreference(session.sub, body.category, body.enabled);
    } else {
      return NextResponse.json({ success: false, error: "Nothing to change" }, { status: 400 });
    }
    return NextResponse.json({ success: true, ...(await getCustomerNotificationState(session.sub)) });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : "Could not save" }, { status: 503 });
  }
}
