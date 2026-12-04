import crypto from "crypto";
import webpush from "web-push";
import type { WhatsAppTemplateConfig } from "./notification-rules";

/**
 * Provider adapters for the notification engine. Secrets come only from the server environment.
 * Each send returns exactly what the provider said; "ok" means the provider accepted the message,
 * not that the customer received it.
 */

export interface SendOutcome {
  ok: boolean;
  httpStatus?: number;
  providerMessageId?: string;
  error?: string;
}

/* ───────────── Web Push (VAPID) ───────────── */

export function webPushStatus() {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || "";
  // The VAPID subject is the business's contact (mailto: or https:). It must be supplied, never invented.
  const subject = process.env.VAPID_SUBJECT?.trim() || "";
  const missing = [!publicKey && "VAPID_PUBLIC_KEY", !privateKey && "VAPID_PRIVATE_KEY", !/^(mailto:|https:\/\/)/.test(subject) && "VAPID_SUBJECT"].filter(
    Boolean
  ) as string[];
  return { configured: missing.length === 0, publicKey, missing };
}

export interface StoredPushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export async function sendWebPush(sub: StoredPushSubscription, payload: Record<string, unknown>): Promise<SendOutcome> {
  const status = webPushStatus();
  if (!status.configured) return { ok: false, error: `Web Push not configured (${status.missing.join(", ")})` };
  try {
    const res = await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload),
      {
        TTL: 60 * 60 * 24,
        urgency: "normal",
        timeout: 15_000,
        vapidDetails: { subject: process.env.VAPID_SUBJECT!.trim(), publicKey: status.publicKey, privateKey: process.env.VAPID_PRIVATE_KEY!.trim() },
      }
    );
    return { ok: res.statusCode >= 200 && res.statusCode < 300, httpStatus: res.statusCode };
  } catch (err: unknown) {
    const e = err as { statusCode?: number; body?: string; message?: string };
    return { ok: false, httpStatus: e.statusCode, error: (e.body || e.message || "Web Push failed").slice(0, 500) };
  }
}

/** Only real browser push endpoints are stored (https, known shape, with keys). */
export function isValidPushSubscription(v: unknown): v is { endpoint: string; keys: { p256dh: string; auth: string } } {
  if (!v || typeof v !== "object") return false;
  const s = v as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  return (
    typeof s.endpoint === "string" &&
    s.endpoint.length <= 2000 &&
    /^https:\/\/[^\s/]+\/\S+$/.test(s.endpoint) &&
    typeof s.keys?.p256dh === "string" &&
    /^[A-Za-z0-9_-]{40,200}={0,2}$/.test(s.keys.p256dh) &&
    typeof s.keys?.auth === "string" &&
    /^[A-Za-z0-9_-]{10,100}={0,2}$/.test(s.keys.auth)
  );
}

/* ───────────── WhatsApp (Meta Cloud API, approved templates only) ───────────── */

const GRAPH_VERSION = "v21.0";

export function whatsAppStatus() {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || "";
  const phoneId = process.env.WHATSAPP_PHONE_ID?.trim() || "";
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim() || "";
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim() || "";
  const missing = [!token && "WHATSAPP_ACCESS_TOKEN", !phoneId && "WHATSAPP_PHONE_ID"].filter(Boolean) as string[];
  const webhookMissing = [!appSecret && "WHATSAPP_APP_SECRET", !verifyToken && "WHATSAPP_VERIFY_TOKEN"].filter(Boolean) as string[];
  return { configured: missing.length === 0, missing, webhookConfigured: webhookMissing.length === 0, webhookMissing };
}

/** E.164 digits without "+". Indian 10-digit mobiles get the 91 prefix; anything else must already include a country code. */
export function toWhatsAppNumber(phone: string | null | undefined): string | null {
  const digits = (phone || "").replace(/\D/g, "");
  if (/^[6-9]\d{9}$/.test(digits)) return `91${digits}`;
  if (/^0[6-9]\d{9}$/.test(digits)) return `91${digits.slice(1)}`;
  if (/^[1-9]\d{10,14}$/.test(digits)) return digits;
  return null;
}

export async function sendWhatsAppTemplate(params: {
  to: string;
  template: WhatsAppTemplateConfig;
  values: string[];
}): Promise<SendOutcome> {
  const status = whatsAppStatus();
  if (!status.configured) return { ok: false, error: `WhatsApp not configured (${status.missing.join(", ")})` };
  const to = toWhatsAppNumber(params.to);
  if (!to) return { ok: false, httpStatus: 400, error: "Customer mobile number is not valid for WhatsApp" };

  const body = {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: params.template.name,
      language: { code: params.template.language },
      ...(params.values.length
        ? { components: [{ type: "body", parameters: params.values.map((text) => ({ type: "text", text: text.slice(0, 1024) })) }] }
        : {}),
    },
  };
  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(process.env.WHATSAPP_PHONE_ID!.trim())}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN!.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { messages?: { id?: string }[]; error?: { message?: string } };
    if (!res.ok) return { ok: false, httpStatus: res.status, error: json.error?.message || `WhatsApp HTTP ${res.status}` };
    return { ok: true, httpStatus: res.status, providerMessageId: json.messages?.[0]?.id };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not reach WhatsApp" };
  }
}

/** Valid only when X-Hub-Signature-256 is the HMAC-SHA256 of the exact raw body with the app secret. */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string | undefined): boolean {
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(`sha256=${crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex")}`);
  const given = Buffer.from(header);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

