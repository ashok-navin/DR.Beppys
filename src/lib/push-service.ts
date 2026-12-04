import { NotificationSettings } from "@/types";

export interface PushServiceStatus {
  browserNotificationApiSupported: boolean;
  vapidConfigured: boolean;
  publicKey: string;
  mode: "vapid" | "live_browser";
}

/**
 * Reports browser push configuration status. Works immediately via Service Worker
 * + logged-in browser queue (`live_browser`) and activates background Push API when VAPID keys are supplied.
 */
export function getPushServiceStatus(
  browserConfig?: NotificationSettings["browserPush"]
): PushServiceStatus {
  const publicKey =
    browserConfig?.vapidPublicKey ||
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
    process.env.VAPID_PUBLIC_KEY ||
    "";
  const privateKey =
    browserConfig?.vapidPrivateKey || process.env.VAPID_PRIVATE_KEY || "";
  const vapidConfigured = Boolean(publicKey && privateKey);

  return {
    browserNotificationApiSupported: true,
    vapidConfigured,
    publicKey,
    mode: vapidConfigured ? "vapid" : "live_browser",
  };
}

