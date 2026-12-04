/**
 * Notification engine against PostgreSQL (Phase 5). Providers are mocked: nothing is ever sent.
 *
 *   TEST_DATABASE_URL=postgres://user:pass@127.0.0.1:5433/postgres npx vitest run src/__tests__/notification-engine.db.test.ts
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sendWhatsAppTemplate = vi.fn();
const sendWebPush = vi.fn();
vi.mock("../lib/notification-channels", async (orig) => ({
  ...(await orig<typeof import("../lib/notification-channels")>()),
  whatsAppStatus: () => ({ configured: true, missing: [], webhookConfigured: true, webhookMissing: [] }),
  webPushStatus: () => ({ configured: true, publicKey: "test-public-key", missing: [] }),
  sendWhatsAppTemplate: (...a: unknown[]) => sendWhatsAppTemplate(...a),
  sendWebPush: (...a: unknown[]) => sendWebPush(...a),
}));

const URL = process.env.TEST_DATABASE_URL;
const d = URL ? describe : describe.skip;

// 12:00 IST on 2026-12-01; reminders configured with a 60-minute delay are due at 13:00 IST
const T0 = new Date("2026-12-01T06:30:00Z");
const AFTER_DUE = new Date(T0.getTime() + 61 * 60_000);
const C = "nt-cust-1";
const C2 = "nt-cust-2";

const READY = {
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
    interest: { enabled: true, channels: ["whatsapp"], delayMinutes: 60, expiryHours: 24, cooldownDays: 7, whatsappTemplate: { name: "viewed", language: "en", params: ["productName"] } },
    repeat: {},
  },
  quietHours: { start: "21:00", end: "09:00", timezone: "Asia/Kolkata" },
  caps: { perDay: 2, perWeek: 5 },
  maxAttempts: 3,
  backoffMinutes: 15,
};

d("Notification engine on PostgreSQL", () => {
  let e: typeof import("../lib/notification-engine");
  let pool: NonNullable<ReturnType<typeof import("../lib/db").getDbPool>>;
  const sub = { endpoint: "https://push.example.test/send/abc", keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } };

  const schedules = async (customerId = C) =>
    (await pool.query("SELECT * FROM notification_schedule WHERE customer_id = $1 ORDER BY id", [customerId])).rows;

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    e = await import("../lib/notification-engine");
    pool = (await import("../lib/db")).getDbPool()!;
  });

  beforeEach(async () => {
    sendWhatsAppTemplate.mockReset().mockResolvedValue({ ok: true, httpStatus: 200, providerMessageId: "wamid.TEST1" });
    sendWebPush.mockReset().mockResolvedValue({ ok: true, httpStatus: 201 });
    for (const t of ["notification_attempt", "notification_schedule", "communication_consent", "notification_preference", "cart_abandonment_event", "product_interest_event", "push_subscription"]) {
      await pool.query(`DELETE FROM ${t}`);
    }
    await pool.query("DELETE FROM customers WHERE id IN ($1, $2)", [C, C2]);
    await pool.query("INSERT INTO customers (id, name, email, phone) VALUES ($1, 'Asha Raman', 'asha@example.test', '9000000101'), ($2, 'Ravi K', 'ravi@example.test', '9000000101')", [C, C2]);
    await e.updateEngineConfig(READY, "test");
  });

  const cart = [{ productId: "db-prod-1", productName: "Neem Comb", quantity: 1 }];

  it("tracks and schedules nothing without consent", async () => {
    expect((await e.recordCart(C, cart, 100, T0)).scheduled).toBe(0);
    expect((await e.recordProductInterest(C, { id: "db-prod-1", name: "Neem Comb" }, T0)).recorded).toBe(false);
    expect(await schedules()).toHaveLength(0);
    expect((await pool.query("SELECT 1 FROM product_interest_event")).rowCount).toBe(0);
  });

  it("schedules after consent, one per consented channel, and replans when the cart changes", async () => {
    await e.recordConsent({ customerId: C, channel: "whatsapp", status: "granted", source: "account" });
    await e.recordConsent({ customerId: C, channel: "whatsapp", status: "granted", source: "account" }); // repeat click: no new row
    expect((await pool.query("SELECT 1 FROM communication_consent WHERE customer_id = $1", [C])).rowCount).toBe(1);

    await e.recordCart(C, cart, 100, T0);
    let rows = await schedules();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ channel: "whatsapp", category: "cart", status: "queued" });
    expect(new Date(rows[0].due_at).getTime()).toBe(T0.getTime() + 60 * 60_000);

    await e.recordCart(C, cart, 100, T0); // same contents: nothing new
    expect(await schedules()).toHaveLength(1);

    await e.recordCart(C, [{ ...cart[0], quantity: 2 }], 200, T0);
    rows = await schedules();
    expect(rows.map((r) => r.status)).toEqual(["cancelled", "queued"]);
    expect(rows[0].status_reason).toBe("cart changed");
    expect(rows[1].payload.cartVersion).toBe(2);
  });

  it("cancels everything queued when consent is withdrawn", async () => {
    await e.recordConsent({ customerId: C, channel: "whatsapp", status: "granted", source: "account" });
    await e.recordCart(C, cart, 100, T0);
    await e.recordConsent({ customerId: C, channel: "whatsapp", status: "withdrawn", source: "account" });
    expect((await schedules())[0]).toMatchObject({ status: "cancelled", status_reason: "consent withdrawn" });
  });

  it("stops cart and product reminders when the customer orders", async () => {
    await e.recordConsent({ customerId: C, channel: "whatsapp", status: "granted", source: "account" });
    await e.recordCart(C, cart, 100, T0);
    await e.recordProductInterest(C, { id: "db-prod-1", name: "Neem Comb" }, T0);
    await e.recordProductInterest(C, { id: "db-prod-2", name: "Other" }, T0);
    await e.onOrderPlaced({ email: "ASHA@example.test", productIds: ["db-prod-1"] });
    const byKey = Object.fromEntries((await schedules()).map((r) => [`${r.category}:${r.payload.productId ?? "cart"}`, r.status]));
    expect(byKey).toEqual({ "cart:cart": "cancelled", "interest:db-prod-1": "cancelled", "interest:db-prod-2": "queued" });
  });

  it("sends a due reminder and records exactly what the provider said", async () => {
    await e.recordConsent({ customerId: C, channel: "whatsapp", status: "granted", source: "account" });
    await e.recordCart(C, cart, 100, T0);
    expect((await e.processDueNotifications({ now: T0 })).claimed).toBe(0); // not due yet
    const r = await e.processDueNotifications({ now: AFTER_DUE });
    expect(r).toMatchObject({ claimed: 1, accepted: 1 });
    expect(sendWhatsAppTemplate).toHaveBeenCalledTimes(1);
    const call = sendWhatsAppTemplate.mock.calls[0][0];
    expect(call.template.name).toBe("cart_reminder");
    expect(call.values[0]).toBe("Asha");
    expect(call.values[1]).toBe("Neem Comb");
    expect(call.values[2]).toMatch(/\/cart$/);
    const s = (await schedules())[0];
    expect(s.status).toBe("accepted");
    const a = (await pool.query("SELECT * FROM notification_attempt WHERE schedule_id = $1", [s.id])).rows;
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ outcome: "accepted", provider: "whatsapp_cloud", provider_message_id: "wamid.TEST1", delivery_status: null });
  });

  it("re-checks consent at send time", async () => {
    await e.recordConsent({ customerId: C, channel: "whatsapp", status: "granted", source: "account" });
    await e.recordCart(C, cart, 100, T0);
    // Withdrawal written directly (bypassing the cancel) to prove the dispatcher checks again
    await pool.query("INSERT INTO communication_consent (customer_id, channel, status, source) VALUES ($1, 'whatsapp', 'withdrawn', 'admin')", [C]);
    const r = await e.processDueNotifications({ now: AFTER_DUE });
    expect(r.cancelled).toBe(1);
    expect(sendWhatsAppTemplate).not.toHaveBeenCalled();
  });

  it("retries temporary failures with backoff and stops on permanent ones", async () => {
    await e.recordConsent({ customerId: C, channel: "whatsapp", status: "granted", source: "account" });
    await e.recordCart(C, cart, 100, T0);
    sendWhatsAppTemplate.mockResolvedValueOnce({ ok: false, httpStatus: 503, error: "busy" });
    expect((await e.processDueNotifications({ now: AFTER_DUE })).retried).toBe(1);
    let s = (await schedules())[0];
    expect(s).toMatchObject({ status: "queued", attempts: 1 });
    expect(new Date(s.next_attempt_at).getTime()).toBe(AFTER_DUE.getTime() + 15 * 60_000);

    sendWhatsAppTemplate.mockResolvedValueOnce({ ok: false, httpStatus: 400, error: "template paused" });
    expect((await e.processDueNotifications({ now: new Date(AFTER_DUE.getTime() + 16 * 60_000) })).failed).toBe(1);
    s = (await schedules())[0];
    expect(s.status).toBe("failed");
    expect(s.status_reason).toMatch(/HTTP 400/);
    expect((await pool.query("SELECT outcome FROM notification_attempt ORDER BY id")).rows.map((x) => x.outcome)).toEqual(["failed", "failed"]);
  });

  it("marks gone browser subscriptions expired and does not retry", async () => {
    await e.savePushSubscription(C, sub);
    await e.recordConsent({ customerId: C, channel: "browser_push", status: "granted", source: "browser_prompt" });
    await e.recordCart(C, cart, 100, T0);
    sendWebPush.mockResolvedValueOnce({ ok: false, httpStatus: 410, error: "gone" });
    const r = await e.processDueNotifications({ now: AFTER_DUE });
    expect(r.failed).toBe(1);
    expect((await pool.query("SELECT status FROM push_subscription")).rows[0].status).toBe("expired");
  });

  it("sends a browser notification with a signed click id", async () => {
    await e.savePushSubscription(C, sub);
    await e.recordConsent({ customerId: C, channel: "browser_push", status: "granted", source: "browser_prompt" });
    await e.recordCart(C, cart, 100, T0);
    await e.processDueNotifications({ now: AFTER_DUE });
    const payload = sendWebPush.mock.calls[0][1];
    expect(payload).toMatchObject({ title: "Still thinking, Asha?", body: "Neem Comb is in your cart", url: "/cart" });
    expect(typeof payload.aid).toBe("number");
    expect(typeof payload.sig).toBe("string");
    expect(await e.recordPushClick(payload.aid)).toBe(true);
  });

  it("holds messages during quiet hours", async () => {
    await e.recordConsent({ customerId: C, channel: "whatsapp", status: "granted", source: "account" });
    const evening = new Date("2026-12-01T14:45:00Z"); // 20:15 IST → due 21:15 IST
    await e.recordCart(C, cart, 100, evening);
    const r = await e.processDueNotifications({ now: new Date("2026-12-01T15:50:00Z") });
    expect(r.deferred).toBe(1);
    expect(sendWhatsAppTemplate).not.toHaveBeenCalled();
    expect(new Date((await schedules())[0].next_attempt_at).toISOString()).toBe("2026-12-02T03:30:00.000Z");
  });

  it("enforces the daily cap across reminder types", async () => {
    await e.updateEngineConfig({ ...READY, caps: { perDay: 1, perWeek: 5 } }, "test");
    await e.recordConsent({ customerId: C, channel: "whatsapp", status: "granted", source: "account" });
    await e.recordCart(C, cart, 100, T0);
    await e.recordProductInterest(C, { id: "db-prod-2", name: "Other" }, T0);
    const r = await e.processDueNotifications({ now: AFTER_DUE });
    expect(r.accepted).toBe(1);
    expect(r.deferred).toBe(1);
  });

  it("never sends the same reminder twice when two workers run at once", async () => {
    await e.recordConsent({ customerId: C, channel: "whatsapp", status: "granted", source: "account" });
    await e.recordCart(C, cart, 100, T0);
    sendWhatsAppTemplate.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 50));
      return { ok: true, httpStatus: 200, providerMessageId: "wamid.X" };
    });
    const [a, b] = await Promise.all([e.processDueNotifications({ now: AFTER_DUE }), e.processDueNotifications({ now: AFTER_DUE })]);
    expect(a.accepted + b.accepted).toBe(1);
    expect(sendWhatsAppTemplate).toHaveBeenCalledTimes(1);
  });

  it("applies WhatsApp delivery receipts in order and honours STOP replies", async () => {
    await e.recordConsent({ customerId: C, channel: "whatsapp", status: "granted", source: "account" });
    await e.recordConsent({ customerId: C2, channel: "whatsapp", status: "granted", source: "account" });
    await e.recordCart(C, cart, 100, T0);
    await e.processDueNotifications({ now: AFTER_DUE });
    expect(await e.applyWhatsAppStatus("wamid.TEST1", "delivered", new Date())).toBe(true);
    expect(await e.applyWhatsAppStatus("wamid.TEST1", "sent", new Date())).toBe(false); // never backwards
    expect(await e.applyWhatsAppStatus("wamid.TEST1", "read", new Date())).toBe(true);
    expect((await pool.query("SELECT delivery_status FROM notification_attempt")).rows[0].delivery_status).toBe("read");

    // Both customers share the number: a STOP from it withdraws both
    expect(await e.withdrawWhatsAppByPhone("919000000101")).toBe(2);
    expect(await e.getConsentState(C, "whatsapp")).toBe("withdrawn");
    expect(await e.getConsentState(C2, "whatsapp")).toBe("withdrawn");
    const last = (await pool.query("SELECT source FROM communication_consent WHERE customer_id = $1 ORDER BY id DESC LIMIT 1", [C])).rows[0];
    expect(last.source).toBe("whatsapp_stop");
  });

  it("queues a browser campaign only for customers who opted in on an active device", async () => {
    await e.savePushSubscription(C, sub);
    await e.recordConsent({ customerId: C, channel: "browser_push", status: "granted", source: "browser_prompt" });
    await e.savePushSubscription(C2, { ...sub, endpoint: "https://push.example.test/send/def" }); // device but no consent
    const r = await e.createPushCampaign({ title: "New batch", body: "Neem combs are back", url: "/shop", actor: "test", now: T0 });
    expect(r).toMatchObject({ ok: true, queued: 1 });
    const sent = await e.processDueNotifications({ now: T0 });
    expect(sent.accepted).toBe(1);
    expect(sendWebPush.mock.calls[0][1]).toMatchObject({ title: "New batch", url: "/shop" });
  });

  it("releases a claim left by a crashed worker", async () => {
    await e.recordConsent({ customerId: C, channel: "whatsapp", status: "granted", source: "account" });
    await e.recordCart(C, cart, 100, T0);
    await pool.query("UPDATE notification_schedule SET status = 'sending', locked_at = $1", [new Date(AFTER_DUE.getTime() - 11 * 60_000)]);
    expect((await e.processDueNotifications({ now: AFTER_DUE })).accepted).toBe(1);
  });
});
