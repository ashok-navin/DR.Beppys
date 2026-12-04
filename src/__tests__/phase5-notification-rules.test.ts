import crypto from "crypto";
import { describe, expect, it } from "vitest";
import {
  afterFailure,
  backoffDelayMs,
  cartDedupKey,
  decideDispatch,
  emptyEngineConfig,
  fillText,
  firstName,
  globalMissing,
  inQuietHours,
  interestDedupKey,
  isExpiredPushStatus,
  isOptOutMessage,
  isPermanentFailure,
  missingConfig,
  nextAllowedTime,
  sanitizeEngineConfig,
  type DispatchContext,
  type EngineConfig,
} from "../lib/notification-rules";
import { isValidPushSubscription, toWhatsAppNumber, verifyMetaSignature } from "../lib/notification-channels";
import { requiredApiPermission } from "../lib/permissions";

/** A fully configured engine (values are test fixtures, not business defaults). */
function readyConfig(): EngineConfig {
  return sanitizeEngineConfig({
    categories: {
      cart: {
        enabled: true,
        channels: ["whatsapp", "browser_push"],
        delayMinutes: 60,
        expiryHours: 48,
        whatsappTemplate: { name: "cart_reminder", language: "en", params: ["firstName", "productName", "link"] },
        pushTitle: "Still thinking, {{firstName}}?",
        pushBody: "{{productName}} is in your cart",
      },
      interest: { enabled: true, channels: ["browser_push"], delayMinutes: 240, expiryHours: 24, cooldownDays: 7, pushTitle: "t", pushBody: "b" },
      repeat: {},
    },
    quietHours: { start: "21:00", end: "09:00", timezone: "Asia/Kolkata" },
    caps: { perDay: 1, perWeek: 3 },
    maxAttempts: 3,
    backoffMinutes: 15,
  });
}

// 2026-12-01 12:00 IST = 06:30 UTC (inside allowed hours)
const NOON_IST = new Date("2026-12-01T06:30:00Z");

function ctx(over: Partial<DispatchContext> = {}): DispatchContext {
  return {
    now: NOON_IST,
    schedule: { category: "cart", channel: "whatsapp", expiresAt: new Date(NOON_IST.getTime() + 3_600_000), attempts: 0, cartVersion: 4 },
    config: readyConfig(),
    consent: "granted",
    preferenceEnabled: true,
    channelReady: true,
    cart: { version: 4, empty: false, cleared: false, converted: false },
    sentLastDay: 0,
    sentLastWeek: 0,
    ...over,
  };
}

describe("Engine config has no business defaults", () => {
  it("starts with everything unset and every category off", () => {
    const c = emptyEngineConfig();
    expect(c.quietHours).toBeNull();
    expect(c.caps).toEqual({ perDay: null, perWeek: null });
    expect(c.categories.cart.enabled).toBe(false);
    expect(globalMissing(c)).toEqual(["quiet hours", "frequency caps", "max attempts", "retry delay"]);
    expect(missingConfig(c, "cart", "whatsapp")).toContain("approved WhatsApp template");
  });
  it("drops invalid admin input instead of guessing", () => {
    const c = sanitizeEngineConfig({
      quietHours: { start: "25:00", end: "09:00", timezone: "Asia/Kolkata" },
      caps: { perDay: -1, perWeek: "x" },
      maxAttempts: 3.5,
      categories: { cart: { enabled: true, channels: ["sms", "whatsapp"], whatsappTemplate: { name: "Bad Name!", language: "en" } } },
    });
    expect(c.quietHours).toBeNull();
    expect(c.caps).toEqual({ perDay: null, perWeek: null });
    expect(c.maxAttempts).toBeNull();
    expect(c.categories.cart.channels).toEqual(["whatsapp"]);
    expect(c.categories.cart.whatsappTemplate).toBeNull();
    expect(sanitizeEngineConfig({ quietHours: { start: "21:00", end: "09:00", timezone: "Mars/Base" } }).quietHours).toBeNull();
    expect(sanitizeEngineConfig({ quietHours: "none" }).quietHours).toBe("none");
  });
  it("is ready only when everything is set", () => {
    const c = readyConfig();
    expect(missingConfig(c, "cart", "whatsapp")).toEqual([]);
    expect(missingConfig(c, "cart", "browser_push")).toEqual([]);
    expect(missingConfig(c, "interest", "whatsapp")).toContain("WhatsApp not chosen for this reminder");
    expect(missingConfig(c, "repeat", "browser_push")).toContain("category switched off");
  });
});

describe("Quiet hours (time-zone aware, across midnight)", () => {
  const q = { start: "21:00", end: "09:00", timezone: "Asia/Kolkata" };
  it("knows local time", () => {
    expect(inQuietHours(new Date("2026-12-01T06:30:00Z"), q)).toBe(false); // 12:00 IST
    expect(inQuietHours(new Date("2026-12-01T16:00:00Z"), q)).toBe(true); // 21:30 IST
    expect(inQuietHours(new Date("2026-12-01T22:00:00Z"), q)).toBe(true); // 03:30 IST next day
    expect(inQuietHours(new Date("2026-12-02T03:30:00Z"), q)).toBe(false); // 09:00 IST exactly
  });
  it("moves a message to the end of the window", () => {
    expect(nextAllowedTime(new Date("2026-12-01T16:00:00Z"), q).toISOString()).toBe("2026-12-02T03:30:00.000Z"); // 09:00 IST
    const noon = new Date("2026-12-01T06:30:00Z");
    expect(nextAllowedTime(noon, q)).toBe(noon);
  });
  it("treats start === end as no quiet time, and a same-day window correctly", () => {
    expect(inQuietHours(new Date("2026-12-01T16:00:00Z"), { ...q, start: "10:00", end: "10:00" })).toBe(false);
    expect(inQuietHours(new Date("2026-12-01T08:00:00Z"), { start: "13:00", end: "14:00", timezone: "Asia/Kolkata" })).toBe(true); // 13:30 IST
  });
});

describe("Decision right before sending", () => {
  it("sends when everything checks out", () => {
    expect(decideDispatch(ctx())).toEqual({ action: "send" });
  });
  it("expires late messages first", () => {
    expect(decideDispatch(ctx({ schedule: { ...ctx().schedule, expiresAt: NOON_IST } })).action).toBe("expire");
  });
  it("cancels without consent or after withdrawal", () => {
    expect(decideDispatch(ctx({ consent: "withdrawn" }))).toMatchObject({ action: "cancel", reason: "consent withdrawn" });
    expect(decideDispatch(ctx({ consent: "none" }))).toMatchObject({ action: "cancel", reason: "no consent on record" });
  });
  it("cancels when the customer turned the reminder off", () => {
    expect(decideDispatch(ctx({ preferenceEnabled: false })).action).toBe("cancel");
  });
  it("cancels cart reminders after purchase, clearing or a change", () => {
    const base = ctx().cart!;
    expect(decideDispatch(ctx({ cart: { ...base, converted: true } }))).toMatchObject({ reason: "customer ordered" });
    expect(decideDispatch(ctx({ cart: { ...base, cleared: true } }))).toMatchObject({ reason: "cart cleared" });
    expect(decideDispatch(ctx({ cart: { ...base, empty: true } }))).toMatchObject({ reason: "cart cleared" });
    expect(decideDispatch(ctx({ cart: { ...base, version: 5 } })).action).toBe("cancel");
    expect(decideDispatch(ctx({ cart: undefined })).action).toBe("cancel");
  });
  it("cancels product reminders once the product is bought", () => {
    const s = { ...ctx().schedule, category: "interest" as const, channel: "browser_push" as const };
    expect(decideDispatch(ctx({ schedule: s, cart: undefined, purchasedSince: true }))).toMatchObject({ action: "cancel" });
    expect(decideDispatch(ctx({ schedule: s, cart: undefined, purchasedSince: false }))).toEqual({ action: "send" });
  });
  it("cancels when the reminder type was switched off, defers when settings are incomplete", () => {
    const off = readyConfig();
    off.categories.cart.enabled = false;
    expect(decideDispatch(ctx({ config: off })).action).toBe("cancel");
    const incomplete = readyConfig();
    incomplete.caps.perDay = null;
    expect(decideDispatch(ctx({ config: incomplete }))).toMatchObject({ action: "defer" });
  });
  it("defers when the provider isn't ready, a cap is hit, or it is quiet time", () => {
    expect(decideDispatch(ctx({ channelReady: false }))).toMatchObject({ action: "defer", reason: "channel not available" });
    expect(decideDispatch(ctx({ sentLastDay: 1 }))).toMatchObject({ action: "defer", reason: "frequency cap reached" });
    expect(decideDispatch(ctx({ sentLastWeek: 3 }))).toMatchObject({ action: "defer", reason: "frequency cap reached" });
    const night = new Date("2026-12-01T16:00:00Z");
    const d = decideDispatch(ctx({ now: night, schedule: { ...ctx().schedule, expiresAt: new Date(night.getTime() + 86_400_000) } }));
    expect(d).toMatchObject({ action: "defer", reason: "quiet hours" });
    if (d.action === "defer") expect(d.until.toISOString()).toBe("2026-12-02T03:30:00.000Z");
  });
  it("honours an explicit 'no quiet hours' choice", () => {
    const c = readyConfig();
    c.quietHours = "none";
    expect(decideDispatch(ctx({ config: c, now: new Date("2026-12-01T16:00:00Z"), schedule: { ...ctx().schedule, expiresAt: new Date("2026-12-03T00:00:00Z") } }))).toEqual({
      action: "send",
    });
  });
  it("stops after the maximum attempts", () => {
    expect(decideDispatch(ctx({ schedule: { ...ctx().schedule, attempts: 3 } }))).toMatchObject({ action: "fail" });
  });
});

describe("Retries", () => {
  it("backs off exponentially, capped at 24 h", () => {
    expect(backoffDelayMs(1, 15)).toBe(15 * 60_000);
    expect(backoffDelayMs(2, 15)).toBe(30 * 60_000);
    expect(backoffDelayMs(3, 15)).toBe(60 * 60_000);
    expect(backoffDelayMs(30, 15)).toBe(24 * 3_600_000);
  });
  it("retries temporary errors, not permanent ones", () => {
    const base = { config: readyConfig(), now: NOON_IST, expiresAt: new Date(NOON_IST.getTime() + 86_400_000) };
    expect(afterFailure({ ...base, attempts: 1, httpStatus: 503 })).toMatchObject({ action: "retry" });
    expect(afterFailure({ ...base, attempts: 1, httpStatus: 429 })).toMatchObject({ action: "retry" });
    expect(afterFailure({ ...base, attempts: 1 })).toMatchObject({ action: "retry" }); // network error
    expect(afterFailure({ ...base, attempts: 1, httpStatus: 400 })).toMatchObject({ action: "fail" });
    expect(afterFailure({ ...base, attempts: 3, httpStatus: 503 })).toMatchObject({ action: "fail", reason: "maximum attempts reached" });
    expect(afterFailure({ ...base, attempts: 1, httpStatus: 503, expiresAt: new Date(NOON_IST.getTime() + 60_000) })).toMatchObject({ action: "fail" });
  });
  it("classifies provider answers", () => {
    expect(isExpiredPushStatus(410)).toBe(true);
    expect(isExpiredPushStatus(404)).toBe(true);
    expect(isExpiredPushStatus(500)).toBe(false);
    expect(isPermanentFailure(401)).toBe(true);
    expect(isPermanentFailure(408)).toBe(false);
    expect(isPermanentFailure(undefined)).toBe(false);
  });
});

describe("Dedup keys and text", () => {
  it("one cart reminder per cart version and channel", () => {
    expect(cartDedupKey("c1", 3, "whatsapp")).toBe("cart:c1:v3:whatsapp");
  });
  it("one interest reminder per product per cooldown window", () => {
    const a = interestDedupKey("c1", "p1", "browser_push", new Date("2026-12-01T00:00:00Z"), 7);
    const b = interestDedupKey("c1", "p1", "browser_push", new Date("2026-12-02T00:00:00Z"), 7);
    const later = interestDedupKey("c1", "p1", "browser_push", new Date("2026-12-20T00:00:00Z"), 7);
    expect(a).toBe(b);
    expect(later).not.toBe(a);
  });
  it("fills only known variables", () => {
    expect(fillText("Hi {{firstName}}, {{ productName }} {{unknown}}", { firstName: "Asha", productName: "Comb", link: "" })).toBe("Hi Asha, Comb {{unknown}}");
    expect(firstName("  Asha Raman ")).toBe("Asha");
    expect(firstName("")).toBe("there");
  });
  it("recognises STOP replies only as the whole message", () => {
    for (const t of ["STOP", "stop", " Stop. ", "unsubscribe", "Opt out"]) expect(isOptOutMessage(t)).toBe(true);
    for (const t of ["don't stop", "stop sending me the comb pics please", "", undefined]) expect(isOptOutMessage(t)).toBe(false);
  });
});

describe("Provider input checks", () => {
  it("verifies Meta webhook signatures on the raw body", () => {
    const body = '{"entry":[]}';
    const sig = "sha256=" + crypto.createHmac("sha256", "s3cret").update(body).digest("hex");
    expect(verifyMetaSignature(body, sig, "s3cret")).toBe(true);
    expect(verifyMetaSignature(body + " ", sig, "s3cret")).toBe(false);
    expect(verifyMetaSignature(body, sig, "other")).toBe(false);
    expect(verifyMetaSignature(body, null, "s3cret")).toBe(false);
    expect(verifyMetaSignature(body, sig, undefined)).toBe(false);
  });
  it("accepts only real push subscriptions", () => {
    const good = { endpoint: "https://fcm.googleapis.com/fcm/send/abc123", keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } };
    expect(isValidPushSubscription(good)).toBe(true);
    expect(isValidPushSubscription({ ...good, endpoint: "browser-session:cust-1" })).toBe(false);
    expect(isValidPushSubscription({ ...good, endpoint: "http://fcm.googleapis.com/x" })).toBe(false);
    expect(isValidPushSubscription({ endpoint: good.endpoint })).toBe(false);
  });
  it("normalises WhatsApp numbers without guessing foreign country codes", () => {
    expect(toWhatsAppNumber("98400 33344")).toBe("919840033344");
    expect(toWhatsAppNumber("+91 98400 33344")).toBe("919840033344");
    expect(toWhatsAppNumber("09840033344")).toBe("919840033344");
    expect(toWhatsAppNumber("+44 7700 900123")).toBe("447700900123");
    expect(toWhatsAppNumber("12345")).toBeNull();
    expect(toWhatsAppNumber(undefined)).toBeNull();
  });
});

describe("Notification routes", () => {
  it("are admin-only where they change settings", () => {
    expect(requiredApiPermission("/api/admin/notifications", "PUT")).toBe("notifications.manage");
    expect(requiredApiPermission("/api/cron/notifications", "POST")).toBe("notifications.manage");
  });
});

describe("Public notification routes protect themselves", () => {
  it("rejects an unsigned or wrongly signed WhatsApp webhook", async () => {
    const { NextRequest } = await import("next/server");
    process.env.WHATSAPP_APP_SECRET = "s3cret";
    const { POST } = await import("../app/api/webhooks/whatsapp/route");
    const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: "919840033344", text: { body: "STOP" } }] } }] }] });
    const unsigned = await POST(new NextRequest("http://localhost/api/webhooks/whatsapp", { method: "POST", body }));
    expect(unsigned.status).toBe(401);
    const wrong = await POST(
      new NextRequest("http://localhost/api/webhooks/whatsapp", { method: "POST", body, headers: { "x-hub-signature-256": "sha256=" + "0".repeat(64) } })
    );
    expect(wrong.status).toBe(401);
  });

  it("answers Meta's handshake only with the right verify token", async () => {
    const { NextRequest } = await import("next/server");
    process.env.WHATSAPP_VERIFY_TOKEN = "verify-me";
    const { GET } = await import("../app/api/webhooks/whatsapp/route");
    const ok = await GET(new NextRequest("http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42"));
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("42");
    const bad = await GET(new NextRequest("http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42"));
    expect(bad.status).toBe(403);
  });

  it("refuses a forged push-click id", async () => {
    const { NextRequest } = await import("next/server");
    const { POST } = await import("../app/api/notifications/click/route");
    const res = await POST(new NextRequest("http://localhost/api/notifications/click", { method: "POST", body: JSON.stringify({ aid: 1, sig: "forged" }) }));
    expect(res.status).toBe(400);
  });

  it("needs a customer session for preferences and subscriptions", async () => {
    const { NextRequest } = await import("next/server");
    const prefs = await import("../app/api/customers/notification-preferences/route");
    expect((await prefs.GET(new NextRequest("http://localhost/api/customers/notification-preferences"))).status).toBe(401);
    const subscribe = await import("../app/api/notifications/subscribe/route");
    const res = await subscribe.POST(new NextRequest("http://localhost/api/notifications/subscribe", { method: "POST", body: "{}" }));
    expect(res.status).toBe(401);
  });
});
