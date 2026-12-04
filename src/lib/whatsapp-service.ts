import { NotificationSettings } from "@/types";

export interface WhatsAppSendResult {
  ok: boolean;
  mode: "live" | "provision";
  status: "sent" | "provision_queued" | "failed";
  providerMessageId?: string;
  waDeepLink?: string;
  error?: string;
}

/**
 * Normalizes a phone number into digits suitable for WhatsApp (defaults 10-digit Indian numbers to 91 prefix).
 */
export function formatWhatsAppPhone(phone?: string): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

/**
 * Generates a pre-filled click-to-chat WhatsApp link for customer or admin manual follow-up.
 */
export function buildWhatsAppDeepLink(phone: string, message: string): string {
  const normalized = formatWhatsAppPhone(phone);
  if (!normalized) return "";
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

/**
 * Safely interpolates {{variable}} placeholders in a notification template string.
 */
export function renderNotificationTemplate(
  template: string,
  variables: Record<string, string | number | undefined>
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const val = variables[key];
    return val !== undefined && val !== null ? String(val) : "";
  });
}

/**
 * Determines whether WhatsApp delivery runs live (Meta Cloud API / Webhook) or in Provision Mode.
 */
export function getWhatsAppServiceStatus(waConfig?: NotificationSettings["whatsapp"]) {
  const provider =
    waConfig?.provider && waConfig.provider !== "provision"
      ? waConfig.provider
      : (process.env.WHATSAPP_PROVIDER as "provision" | "meta_cloud" | "webhook") || "provision";

  const apiKey = waConfig?.apiKey || process.env.WHATSAPP_API_KEY || "";
  const phoneNumberId = waConfig?.phoneNumberId || process.env.WHATSAPP_PHONE_ID || "";
  const webhookUrl = waConfig?.webhookUrl || process.env.WHATSAPP_WEBHOOK_URL || "";

  const isMetaReady = provider === "meta_cloud" && Boolean(apiKey && phoneNumberId);
  const isWebhookReady = provider === "webhook" && Boolean(webhookUrl);
  const configured = isMetaReady || isWebhookReady;

  return {
    configured,
    provider: configured ? provider : "provision",
    mode: configured ? ("live" as const) : ("provision" as const),
  };
}

/**
 * Sends a WhatsApp reminder message using Meta Cloud API, a configured custom webhook,
 * or records a queued Provision Mode dispatch with a ready-to-send wa.me link.
 */
export async function sendWhatsAppMessage(opts: {
  toPhone: string;
  message: string;
  waConfig?: NotificationSettings["whatsapp"];
}): Promise<WhatsAppSendResult> {
  const normalized = formatWhatsAppPhone(opts.toPhone);
  if (!normalized || normalized.length < 10) {
    return {
      ok: false,
      mode: "provision",
      status: "failed",
      error: "Valid customer mobile number is required for WhatsApp delivery.",
    };
  }

  const waDeepLink = buildWhatsAppDeepLink(normalized, opts.message);
  const statusInfo = getWhatsAppServiceStatus(opts.waConfig);

  if (statusInfo.mode === "provision") {
    return {
      ok: true,
      mode: "provision",
      status: "provision_queued",
      waDeepLink,
    };
  }

  if (statusInfo.provider === "meta_cloud") {
    const apiKey = opts.waConfig?.apiKey || process.env.WHATSAPP_API_KEY || "";
    const phoneId = opts.waConfig?.phoneNumberId || process.env.WHATSAPP_PHONE_ID || "";
    try {
      const res = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: normalized,
          type: "text",
          text: { preview_url: true, body: opts.message },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          mode: "live",
          status: "failed",
          waDeepLink,
          error: json?.error?.message || `Meta Cloud API HTTP ${res.status}`,
        };
      }
      return {
        ok: true,
        mode: "live",
        status: "sent",
        providerMessageId: json?.messages?.[0]?.id,
        waDeepLink,
      };
    } catch (err: any) {
      return {
        ok: false,
        mode: "live",
        status: "failed",
        waDeepLink,
        error: err?.message || "Failed to reach Meta WhatsApp Cloud API",
      };
    }
  }

  // Webhook provider (Gupshup / Interakt / AiSensy / WATI / Twilio bridge)
  const webhookUrl = opts.waConfig?.webhookUrl || process.env.WHATSAPP_WEBHOOK_URL || "";
  const apiKey = opts.waConfig?.apiKey || process.env.WHATSAPP_API_KEY || "";
  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        phone: normalized,
        message: opts.message,
        brand: "Dr Beppy's",
        timestamp: new Date().toISOString(),
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        mode: "live",
        status: "failed",
        waDeepLink,
        error: text || `WhatsApp webhook HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      mode: "live",
      status: "sent",
      waDeepLink,
    };
  } catch (err: any) {
    return {
      ok: false,
      mode: "live",
      status: "failed",
      waDeepLink,
      error: err?.message || "Failed to deliver WhatsApp webhook payload",
    };
  }
}

