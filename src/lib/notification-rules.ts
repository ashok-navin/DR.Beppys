/**
 * Notification engine rules (Phase 5). Pure functions: no database, clock or provider access,
 * so every rule is unit-tested. The scheduler calls decideDispatch() immediately before each send.
 *
 * Nothing here has a business default. Delays, expiry, quiet hours, caps, retries and message
 * wording are the client's decisions; until they are set, a category simply does not run.
 */

export type Channel = "whatsapp" | "browser_push";
export type Category = "cart" | "interest" | "repeat" | "campaign";
export const CHANNELS: Channel[] = ["whatsapp", "browser_push"];
export const REMINDER_CATEGORIES: Exclude<Category, "campaign">[] = ["cart", "interest", "repeat"];

/** Bump when the consent wording shown to customers changes; stored with every consent record. */
export const CONSENT_TEXT_VERSION = "2026-12-01.1";
export const CONSENT_TEXT: Record<Channel, string> = {
  whatsapp:
    "Send me WhatsApp reminders about my cart and products I viewed. I can reply STOP or turn this off in my account at any time.",
  browser_push:
    "Show browser notifications on this device about my cart and products I viewed. I can turn this off in my account at any time.",
};

export interface WhatsAppTemplateConfig {
  /** Name of a template already approved in WhatsApp Manager */
  name: string;
  /** Template language code, e.g. "en" */
  language: string;
  /** Variables passed as the template's body parameters, in order */
  params: TemplateVariable[];
}
export type TemplateVariable = "firstName" | "productName" | "link";
export const TEMPLATE_VARIABLES: TemplateVariable[] = ["firstName", "productName", "link"];

export interface CategoryConfig {
  enabled: boolean;
  channels: Channel[];
  /** Minutes after the trigger (cart change / product view) before the reminder is due */
  delayMinutes: number | null;
  /** Hours after the due time after which the reminder is dropped instead of sent late */
  expiryHours: number | null;
  /** interest only: one reminder per product per this many days */
  cooldownDays?: number | null;
  whatsappTemplate?: WhatsAppTemplateConfig | null;
  /** Browser notification wording; may use {{firstName}} and {{productName}} */
  pushTitle?: string | null;
  pushBody?: string | null;
}

export interface QuietHours {
  /** "HH:MM", 24-hour, local to `timezone` */
  start: string;
  end: string;
  /** IANA zone, e.g. "Asia/Kolkata" */
  timezone: string;
}

export interface EngineConfig {
  categories: Record<Exclude<Category, "campaign">, CategoryConfig>;
  /** null = not decided yet (automation stays off); "none" = the client chose no quiet hours */
  quietHours: QuietHours | "none" | null;
  caps: { perDay: number | null; perWeek: number | null };
  maxAttempts: number | null;
  /** First retry delay in minutes; doubles each attempt, capped at 24 h */
  backoffMinutes: number | null;
}

const emptyCategory = (): CategoryConfig => ({
  enabled: false,
  channels: [],
  delayMinutes: null,
  expiryHours: null,
  cooldownDays: null,
  whatsappTemplate: null,
  pushTitle: null,
  pushBody: null,
});

export function emptyEngineConfig(): EngineConfig {
  return {
    categories: { cart: emptyCategory(), interest: emptyCategory(), repeat: emptyCategory() },
    quietHours: null,
    caps: { perDay: null, perWeek: null },
    maxAttempts: null,
    backoffMinutes: null,
  };
}

/* ───────────── Config validation ───────────── */

const posInt = (v: unknown, max: number): number | null => {
  const n = Number(v);
  return v !== null && v !== "" && v !== undefined && Number.isInteger(n) && n >= 0 && n <= max ? n : null;
};
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim().slice(0, max);
  return t || null;
}

function cleanTemplate(v: unknown): WhatsAppTemplateConfig | null {
  if (!v || typeof v !== "object") return null;
  const t = v as Record<string, unknown>;
  const name = typeof t.name === "string" && /^[a-z0-9_]{1,512}$/.test(t.name) ? t.name : null;
  const language = typeof t.language === "string" && /^[a-z]{2,3}(_[A-Z]{2})?$/.test(t.language) ? t.language : null;
  const params = Array.isArray(t.params) ? t.params.filter((p): p is TemplateVariable => TEMPLATE_VARIABLES.includes(p as TemplateVariable)) : [];
  return name && language ? { name, language, params } : null;
}

/** Normalises admin input into a safe config (unknown or invalid values become "not set"). */
export function sanitizeEngineConfig(raw: unknown): EngineConfig {
  const base = emptyEngineConfig();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, any>;
  for (const cat of REMINDER_CATEGORIES) {
    const c = (r.categories?.[cat] ?? {}) as Record<string, unknown>;
    base.categories[cat] = {
      enabled: c.enabled === true,
      channels: Array.isArray(c.channels) ? CHANNELS.filter((ch) => (c.channels as unknown[]).includes(ch)) : [],
      delayMinutes: posInt(c.delayMinutes, 60 * 24 * 60),
      expiryHours: posInt(c.expiryHours, 24 * 90),
      cooldownDays: posInt(c.cooldownDays, 365),
      whatsappTemplate: cleanTemplate(c.whatsappTemplate),
      pushTitle: cleanText(c.pushTitle, 80),
      pushBody: cleanText(c.pushBody, 200),
    };
  }
  if (r.quietHours === "none") base.quietHours = "none";
  else if (r.quietHours && typeof r.quietHours === "object") {
    const q = r.quietHours as Record<string, unknown>;
    if (typeof q.start === "string" && HHMM.test(q.start) && typeof q.end === "string" && HHMM.test(q.end) && isValidTimeZone(q.timezone)) {
      base.quietHours = { start: q.start, end: q.end, timezone: q.timezone };
    }
  }
  base.caps = { perDay: posInt(r.caps?.perDay, 50), perWeek: posInt(r.caps?.perWeek, 200) };
  base.maxAttempts = posInt(r.maxAttempts, 10);
  base.backoffMinutes = posInt(r.backoffMinutes, 24 * 60);
  return base;
}

/**
 * What still has to be decided before `category` may send on `channel`. Empty list = ready.
 * Shown in admin so the owner knows exactly what is missing.
 */
export function missingConfig(config: EngineConfig, category: Exclude<Category, "campaign">, channel: Channel): string[] {
  const missing: string[] = [];
  const c = config.categories[category];
  if (!c.enabled) missing.push("category switched off");
  if (!c.channels.includes(channel)) missing.push(`${channel === "whatsapp" ? "WhatsApp" : "browser"} not chosen for this reminder`);
  if (c.delayMinutes === null) missing.push("delay");
  if (c.expiryHours === null || c.expiryHours === 0) missing.push("expiry");
  if (category === "interest" && !c.cooldownDays) missing.push("repeat window (days)");
  if (channel === "whatsapp" && !c.whatsappTemplate) missing.push("approved WhatsApp template");
  if (channel === "browser_push" && (!c.pushTitle || !c.pushBody)) missing.push("browser notification wording");
  missing.push(...globalMissing(config));
  return missing;
}

export function globalMissing(config: EngineConfig): string[] {
  const missing: string[] = [];
  if (config.quietHours === null) missing.push("quiet hours");
  if (config.caps.perDay === null || config.caps.perWeek === null) missing.push("frequency caps");
  if (!config.maxAttempts) missing.push("max attempts");
  if (config.backoffMinutes === null) missing.push("retry delay");
  return missing;
}

/* ───────────── Quiet hours ───────────── */

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Minutes since local midnight in `timeZone`. */
export function localMinuteOfDay(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

/** Quiet window may cross midnight (e.g. 21:00–09:00). start === end means no quiet time. */
export function inQuietHours(date: Date, q: QuietHours): boolean {
  const s = toMinutes(q.start);
  const e = toMinutes(q.end);
  if (s === e) return false;
  const now = localMinuteOfDay(date, q.timezone);
  return s < e ? now >= s && now < e : now >= s || now < e;
}

/** The first moment at or after `date` that is outside quiet hours. */
export function nextAllowedTime(date: Date, q: QuietHours): Date {
  if (!inQuietHours(date, q)) return date;
  const now = localMinuteOfDay(date, q.timezone);
  const e = toMinutes(q.end);
  const wait = (e - now + 24 * 60) % (24 * 60) || 24 * 60;
  const next = new Date(date.getTime() + wait * 60_000);
  next.setUTCSeconds(0, 0);
  return next;
}

/* ───────────── Retries ───────────── */

const MAX_BACKOFF_MS = 24 * 60 * 60_000;

/** Delay before retry number `attempt` (1 = first retry): base, 2×base, 4×base … capped at 24 h. */
export function backoffDelayMs(attempt: number, baseMinutes: number): number {
  const exp = Math.min(Math.max(attempt - 1, 0), 20);
  return Math.min(baseMinutes * 60_000 * 2 ** exp, MAX_BACKOFF_MS);
}

/** Web Push endpoints that are gone for good: stop using the subscription. */
export function isExpiredPushStatus(httpStatus: number | undefined): boolean {
  return httpStatus === 404 || httpStatus === 410;
}

/** Provider answers that will not succeed on retry (bad request, auth, gone). 429 and 5xx are retried. */
export function isPermanentFailure(httpStatus: number | undefined): boolean {
  if (!httpStatus) return false;
  return httpStatus >= 400 && httpStatus < 500 && httpStatus !== 408 && httpStatus !== 429;
}

/* ───────────── Dedup keys ───────────── */

export function cartDedupKey(customerId: string, cartVersion: number, channel: Channel): string {
  return `cart:${customerId}:v${cartVersion}:${channel}`;
}

/** One interest reminder per customer, product and channel per cooldown window. */
export function interestDedupKey(customerId: string, productId: string, channel: Channel, at: Date, cooldownDays: number): string {
  const window = Math.floor(at.getTime() / (cooldownDays * 86_400_000));
  return `interest:${customerId}:${productId}:${channel}:w${window}`;
}

export function campaignDedupKey(campaignId: string, customerId: string, channel: Channel): string {
  return `campaign:${campaignId}:${customerId}:${channel}`;
}

/* ───────────── The decision made right before every send ───────────── */

export type ConsentState = "granted" | "withdrawn" | "none";

export interface DispatchContext {
  now: Date;
  schedule: {
    category: Category;
    channel: Channel;
    expiresAt: Date;
    attempts: number;
    /** cart reminders: the cart version the reminder was planned for */
    cartVersion?: number;
  };
  config: EngineConfig;
  consent: ConsentState;
  /** The customer has not switched this reminder type off */
  preferenceEnabled: boolean;
  /** WhatsApp: provider configured and the customer has a mobile number. Push: VAPID set and an active subscription exists */
  channelReady: boolean;
  /** cart: current cart state; undefined for other categories */
  cart?: { version: number; empty: boolean; cleared: boolean; converted: boolean };
  /** interest: the customer has ordered this product since viewing it */
  purchasedSince?: boolean;
  /** Messages already accepted for this customer (all channels) in the last 24 h / 7 days */
  sentLastDay: number;
  sentLastWeek: number;
}

export type DispatchDecision =
  | { action: "send" }
  | { action: "cancel"; reason: string }
  | { action: "expire"; reason: string }
  | { action: "fail"; reason: string }
  | { action: "defer"; until: Date; reason: string };

const HOUR = 60 * 60_000;

/**
 * Re-validates everything immediately before a send. Order matters: things that make the message
 * pointless or unwanted (expiry, consent, opt-out, purchase, cart change) are checked first, then
 * things that only postpone it (configuration, provider, caps, quiet hours).
 */
export function decideDispatch(ctx: DispatchContext): DispatchDecision {
  const { now, schedule, config } = ctx;

  if (now.getTime() >= schedule.expiresAt.getTime()) return { action: "expire", reason: "expired before it could be sent" };
  if (ctx.consent !== "granted") {
    return { action: "cancel", reason: ctx.consent === "withdrawn" ? "consent withdrawn" : "no consent on record" };
  }
  if (!ctx.preferenceEnabled) return { action: "cancel", reason: "customer turned this reminder off" };

  if (schedule.category === "cart") {
    const cart = ctx.cart;
    if (!cart || cart.converted) return { action: "cancel", reason: "customer ordered" };
    if (cart.cleared || cart.empty) return { action: "cancel", reason: "cart cleared" };
    if (schedule.cartVersion !== undefined && cart.version !== schedule.cartVersion) {
      return { action: "cancel", reason: "cart changed since this reminder was planned" };
    }
  }
  if (schedule.category === "interest" && ctx.purchasedSince) return { action: "cancel", reason: "customer ordered this product" };

  if (schedule.category !== "campaign") {
    const cat = config.categories[schedule.category];
    if (!cat.enabled || !cat.channels.includes(schedule.channel)) return { action: "cancel", reason: "reminder type switched off" };
    const missing = missingConfig(config, schedule.category, schedule.channel);
    if (missing.length) return { action: "defer", until: new Date(now.getTime() + HOUR), reason: `settings incomplete: ${missing.join(", ")}` };
  } else if (globalMissing(config).length) {
    return { action: "defer", until: new Date(now.getTime() + HOUR), reason: `settings incomplete: ${globalMissing(config).join(", ")}` };
  }

  if (config.maxAttempts !== null && schedule.attempts >= config.maxAttempts) return { action: "fail", reason: "maximum attempts reached" };
  if (!ctx.channelReady) return { action: "defer", until: new Date(now.getTime() + HOUR), reason: "channel not available" };

  const { perDay, perWeek } = config.caps;
  if ((perDay !== null && ctx.sentLastDay >= perDay) || (perWeek !== null && ctx.sentLastWeek >= perWeek)) {
    return { action: "defer", until: new Date(now.getTime() + HOUR), reason: "frequency cap reached" };
  }

  if (config.quietHours && config.quietHours !== "none" && inQuietHours(now, config.quietHours)) {
    return { action: "defer", until: nextAllowedTime(now, config.quietHours), reason: "quiet hours" };
  }

  return { action: "send" };
}

/** After a failed attempt: retry later, or give up. `attempts` already includes the one that just failed. */
export function afterFailure(params: {
  attempts: number;
  config: EngineConfig;
  httpStatus?: number;
  now: Date;
  expiresAt: Date;
}): { action: "retry"; at: Date } | { action: "fail"; reason: string } {
  const { attempts, config, httpStatus, now, expiresAt } = params;
  if (isPermanentFailure(httpStatus)) return { action: "fail", reason: `provider refused the message (HTTP ${httpStatus})` };
  if (!config.maxAttempts || attempts >= config.maxAttempts) return { action: "fail", reason: "maximum attempts reached" };
  const at = new Date(now.getTime() + backoffDelayMs(attempts, config.backoffMinutes ?? 0));
  if (at.getTime() >= expiresAt.getTime()) return { action: "fail", reason: "no time left to retry before expiry" };
  return { action: "retry", at };
}

/* ───────────── Message text ───────────── */

export function firstName(fullName: string | null | undefined): string {
  return (fullName || "").trim().split(/\s+/)[0] || "there";
}

export function fillText(template: string, vars: Record<TemplateVariable, string>): string {
  return template.replace(/\{\{\s*(firstName|productName|link)\s*\}\}/g, (_, k: TemplateVariable) => vars[k] ?? "");
}

/** WhatsApp STOP-style keywords (case-insensitive, whole message). */
export function isOptOutMessage(text: unknown): boolean {
  return typeof text === "string" && /^\s*(stop|unsubscribe|stop all|opt out|optout|cancel)\s*[.!]?\s*$/i.test(text);
}
