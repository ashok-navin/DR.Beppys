import { NextResponse } from "next/server";
import { getNotificationSettingsFromDb } from "@/lib/notifications-store";
import { getStoreSettingsFromDb } from "@/lib/store-settings";
import { channelAvailability } from "@/lib/notification-engine";
import { webPushStatus } from "@/lib/notification-channels";
import { CONSENT_TEXT } from "@/lib/notification-rules";

export const dynamic = "force-dynamic";

/**
 * Storefront widget config (no secrets). Reminder channels are offered only when they can actually
 * run (provider configured and at least one reminder type fully set up).
 */
export async function GET() {
  const [notifSettings, storeSettings, available] = await Promise.all([
    getNotificationSettingsFromDb().catch(() => null),
    getStoreSettingsFromDb().catch(() => null),
    channelAvailability().catch(() => ({ whatsapp: false, browser_push: false })),
  ]);
  const wa = notifSettings?.whatsapp;
  const phone = storeSettings?.storePhone || "";
  return NextResponse.json({
    success: true,
    config: {
      // Contact widgets stay hidden until real numbers are configured (no placeholders)
      showFloatingWidgets: Boolean(wa?.showFloatingWidgets),
      floatingWhatsappNumber: wa?.floatingWhatsappNumber || phone.replace(/\D/g, ""),
      floatingCallNumber: wa?.floatingCallNumber || phone,
      defaultGreeting: wa?.defaultGreeting || "",
      // Browser notifications: only when Web Push can really send
      browserPushEnabled: available.browser_push,
      vapidPublicKey: available.browser_push ? webPushStatus().publicKey : "",
      whatsappRemindersAvailable: available.whatsapp,
      consentText: CONSENT_TEXT,
    },
  });
}
