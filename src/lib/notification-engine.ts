import { getDbPool } from "./db";
import { SITE_CONFIG } from "./site-config";
import { purposeToken } from "./session";
import {
  CHANNELS,
  CONSENT_TEXT_VERSION,
  REMINDER_CATEGORIES,
  afterFailure,
  cartDedupKey,
  campaignDedupKey,
  decideDispatch,
  fillText,
  firstName,
  globalMissing,
  interestDedupKey,
  isExpiredPushStatus,
  missingConfig,
  sanitizeEngineConfig,
  type Category,
  type Channel,
  type ConsentState,
  type EngineConfig,
} from "./notification-rules";
import { sendWebPush, sendWhatsAppTemplate, toWhatsAppNumber, webPushStatus, whatsAppStatus } from "./notification-channels";

/**
 * Consent-first notification engine (Phase 5). PostgreSQL only: without a database nothing is
 * tracked or sent (automation is never run from JSON files). Schema: db/migrations/007.
 */

type Row = Record<string, any>;
const db = () => getDbPool();
const siteUrl = () => SITE_CONFIG.url.replace(/\/$/, "");

/* ───────────── Config ───────────── */

export async function getEngineConfig(): Promise<EngineConfig> {
  const pool = db();
  if (!pool) return sanitizeEngineConfig(null);
  const res = await pool.query("SELECT config FROM notification_engine_config WHERE id = 1");
  return sanitizeEngineConfig(res.rows[0]?.config);
}

export async function updateEngineConfig(raw: unknown, actor: string): Promise<EngineConfig> {
  const pool = db();
  if (!pool) throw new Error("Notification automation needs the database.");
  const config = sanitizeEngineConfig(raw);
  await pool.query(
    `INSERT INTO notification_engine_config (id, config, updated_by, updated_at) VALUES (1, $1::jsonb, $2, now())
     ON CONFLICT (id) DO UPDATE SET config = EXCLUDED.config, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [JSON.stringify(config), actor]
  );
  // Reminder types that were switched off stop immediately
  for (const cat of REMINDER_CATEGORIES) {
    const c = config.categories[cat];
    for (const ch of CHANNELS) {
      if (!c.enabled || !c.channels.includes(ch)) {
        await cancelQueued({ category: cat, channel: ch }, "reminder type switched off");
      }
    }
  }
  return config;
}

/* ───────────── Consent & preferences ───────────── */

export async function getConsentState(customerId: string, channel: Channel): Promise<ConsentState> {
  const pool = db();
  if (!pool) return "none";
  const res = await pool.query(
    "SELECT status FROM communication_consent WHERE customer_id = $1 AND channel = $2 AND purpose = 'reminders' ORDER BY recorded_at DESC, id DESC LIMIT 1",
    [customerId, channel]
  );
  return (res.rows[0]?.status as ConsentState) || "none";
}

export interface CustomerNotificationState {
  consent: Record<Channel, { state: ConsentState; recordedAt?: string; source?: string }>;
  preferences: Record<"cart" | "interest" | "repeat", boolean>;
  activePushDevices: number;
}

export async function getCustomerNotificationState(customerId: string): Promise<CustomerNotificationState> {
  const state: CustomerNotificationState = {
    consent: { whatsapp: { state: "none" }, browser_push: { state: "none" } },
    preferences: { cart: true, interest: true, repeat: true },
    activePushDevices: 0,
  };
  const pool = db();
  if (!pool) return state;
  const consent = await pool.query(
    `SELECT DISTINCT ON (channel) channel, status, recorded_at, source FROM communication_consent
     WHERE customer_id = $1 AND purpose = 'reminders' ORDER BY channel, recorded_at DESC, id DESC`,
    [customerId]
  );
  for (const r of consent.rows) {
    state.consent[r.channel as Channel] = { state: r.status, recordedAt: new Date(r.recorded_at).toISOString(), source: r.source };
  }
  const prefs = await pool.query("SELECT category, enabled FROM notification_preference WHERE customer_id = $1", [customerId]);
  for (const r of prefs.rows) state.preferences[r.category as "cart"] = Boolean(r.enabled);
  const push = await pool.query("SELECT COUNT(*)::int AS n FROM push_subscription WHERE customer_id = $1 AND status = 'active'", [customerId]);
  state.activePushDevices = push.rows[0]?.n || 0;
  return state;
}

/**
 * Appends a consent record. Withdrawing cancels everything queued for that channel at once, and
 * withdrawing browser notifications also revokes this customer's push subscriptions.
 */
export async function recordConsent(params: {
  customerId: string;
  channel: Channel;
  status: "granted" | "withdrawn";
  source: "account" | "checkout" | "browser_prompt" | "whatsapp_stop" | "admin";
  contact?: string | null;
}): Promise<void> {
  const pool = db();
  if (!pool) throw new Error("Notification preferences need the database.");
  const current = await getConsentState(params.customerId, params.channel);
  if (current === params.status) return; // no duplicate rows for repeated clicks
  await pool.query(
    `INSERT INTO communication_consent (customer_id, channel, purpose, status, source, consent_text_version, contact)
     VALUES ($1, $2, 'reminders', $3, $4, $5, $6)`,
    [params.customerId, params.channel, params.status, params.source, params.status === "granted" ? CONSENT_TEXT_VERSION : null, params.contact ?? null]
  );
  if (params.status === "withdrawn") {
    await cancelQueued({ customerId: params.customerId, channel: params.channel }, "consent withdrawn");
    if (params.channel === "browser_push") {
      await pool.query("UPDATE push_subscription SET status = 'revoked' WHERE customer_id = $1 AND status = 'active'", [params.customerId]);
    }
  }
}

export async function setPreference(customerId: string, category: "cart" | "interest" | "repeat", enabled: boolean): Promise<void> {
  const pool = db();
  if (!pool) throw new Error("Notification preferences need the database.");
  await pool.query(
    `INSERT INTO notification_preference (customer_id, category, enabled, updated_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (customer_id, category) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()`,
    [customerId, category, enabled]
  );
  if (!enabled) await cancelQueued({ customerId, category }, "customer turned this reminder off");
}

async function cancelQueued(where: { customerId?: string; channel?: Channel; category?: Category; productId?: string }, reason: string): Promise<number> {
  const pool = db();
  if (!pool) return 0;
  const conds = ["status = 'queued'"];
  const vals: unknown[] = [reason];
  if (where.customerId) conds.push(`customer_id = $${vals.push(where.customerId)}`);
  if (where.channel) conds.push(`channel = $${vals.push(where.channel)}`);
  if (where.category) conds.push(`category = $${vals.push(where.category)}`);
  if (where.productId) conds.push(`payload->>'productId' = $${vals.push(where.productId)}`);
  const res = await pool.query(
    `UPDATE notification_schedule SET status = 'cancelled', status_reason = $1, completed_at = now(), updated_at = now() WHERE ${conds.join(" AND ")}`,
    vals
  );
  return res.rowCount || 0;
}

/* ───────────── Push subscriptions ───────────── */

export async function savePushSubscription(customerId: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }, userAgent?: string) {
  const pool = db();
  if (!pool) throw new Error("Browser notifications need the database.");
  await pool.query(
    `INSERT INTO push_subscription (customer_id, endpoint, p256dh, auth, user_agent, status)
     VALUES ($1, $2, $3, $4, $5, 'active')
     ON CONFLICT (endpoint) DO UPDATE SET customer_id = EXCLUDED.customer_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
       user_agent = EXCLUDED.user_agent, status = 'active', failure_count = 0`,
    [customerId, sub.endpoint, sub.keys.p256dh, sub.keys.auth, (userAgent || "").slice(0, 300) || null]
  );
}

export async function removePushSubscription(customerId: string, endpoint: string) {
  const pool = db();
  if (!pool) return;
  await pool.query("UPDATE push_subscription SET status = 'revoked' WHERE customer_id = $1 AND endpoint = $2", [customerId, endpoint]);
}

/* ───────────── Events → schedules ───────────── */

async function consentedChannels(customerId: string, channels: Channel[]): Promise<Channel[]> {
  const out: Channel[] = [];
  for (const ch of channels) if ((await getConsentState(customerId, ch)) === "granted") out.push(ch);
  return out;
}

async function preferenceEnabled(customerId: string, category: Category): Promise<boolean> {
  if (category === "campaign") return true;
  const pool = db()!;
  const res = await pool.query("SELECT enabled FROM notification_preference WHERE customer_id = $1 AND category = $2", [customerId, category]);
  return res.rows[0] ? Boolean(res.rows[0].enabled) : true;
}

async function insertSchedule(params: {
  customerId: string;
  channel: Channel;
  category: Category;
  dedupKey: string;
  payload: Record<string, unknown>;
  dueAt: Date;
  expiresAt: Date;
}): Promise<boolean> {
  const res = await db()!.query(
    `INSERT INTO notification_schedule (customer_id, channel, category, dedup_key, payload, due_at, expires_at, next_attempt_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $6) ON CONFLICT (dedup_key) DO NOTHING`,
    [params.customerId, params.channel, params.category, params.dedupKey, JSON.stringify(params.payload), params.dueAt, params.expiresAt]
  );
  return (res.rowCount || 0) > 0;
}

/**
 * A signed-in customer viewed a product. Recorded only while they have reminder consent on some
 * channel; schedules one reminder per product per cooldown window on each ready channel.
 */
export async function recordProductInterest(
  customerId: string,
  product: { id: string; name: string; slug?: string },
  now = new Date()
): Promise<{ recorded: boolean; scheduled: number }> {
  const pool = db();
  if (!pool) return { recorded: false, scheduled: 0 };
  const channels = await consentedChannels(customerId, CHANNELS);
  if (!channels.length) return { recorded: false, scheduled: 0 };

  await pool.query("INSERT INTO product_interest_event (customer_id, product_id, occurred_at) VALUES ($1, $2, $3)", [customerId, product.id, now]);
  if (!(await preferenceEnabled(customerId, "interest"))) return { recorded: true, scheduled: 0 };

  const config = await getEngineConfig();
  const cat = config.categories.interest;
  let scheduled = 0;
  for (const ch of channels) {
    if (missingConfig(config, "interest", ch).length) continue;
    const dueAt = new Date(now.getTime() + cat.delayMinutes! * 60_000);
    const ok = await insertSchedule({
      customerId,
      channel: ch,
      category: "interest",
      dedupKey: interestDedupKey(customerId, product.id, ch, now, cat.cooldownDays!),
      payload: { productId: product.id, productName: product.name, productSlug: product.slug || product.id, viewedAt: now.toISOString() },
      dueAt,
      expiresAt: new Date(dueAt.getTime() + cat.expiryHours! * 3_600_000),
    });
    if (ok) scheduled++;
  }
  return { recorded: true, scheduled };
}

export interface CartLine {
  productId: string;
  productName: string;
  quantity: number;
}

/**
 * Stores the signed-in customer's current cart. Any change gets a new version: reminders planned for
 * an older version are cancelled and one new reminder is planned for the new contents.
 */
export async function recordCart(customerId: string, items: CartLine[], subtotal: number, now = new Date()): Promise<{ version: number; scheduled: number }> {
  const pool = db();
  if (!pool) return { version: 0, scheduled: 0 };
  const clean = items
    .filter((i) => i.productId && i.quantity > 0)
    .slice(0, 50)
    .map((i) => ({ productId: String(i.productId).slice(0, 50), productName: String(i.productName).slice(0, 200), quantity: Math.min(99, Math.floor(i.quantity)) }));
  const key = JSON.stringify(clean.map((i) => [i.productId, i.quantity]).sort());

  const existing = await pool.query("SELECT items, version FROM cart_abandonment_event WHERE customer_id = $1", [customerId]);
  const prevKey = existing.rows[0]
    ? JSON.stringify((existing.rows[0].items as CartLine[]).map((i) => [i.productId, i.quantity]).sort())
    : null;
  if (prevKey === key) return { version: existing.rows[0].version, scheduled: 0 };

  const res = await pool.query(
    `INSERT INTO cart_abandonment_event (customer_id, items, subtotal, version, updated_at, cleared_at, converted_at)
     VALUES ($1, $2::jsonb, $3, 1, $4, $5, NULL)
     ON CONFLICT (customer_id) DO UPDATE SET items = EXCLUDED.items, subtotal = EXCLUDED.subtotal,
       version = cart_abandonment_event.version + 1, updated_at = EXCLUDED.updated_at, cleared_at = EXCLUDED.cleared_at, converted_at = NULL
     RETURNING version`,
    [customerId, JSON.stringify(clean), Math.max(0, Number(subtotal) || 0), now, clean.length ? null : now]
  );
  const version = Number(res.rows[0].version);
  await cancelQueued({ customerId, category: "cart" }, clean.length ? "cart changed" : "cart cleared");
  if (!clean.length || !(await preferenceEnabled(customerId, "cart"))) return { version, scheduled: 0 };

  const config = await getEngineConfig();
  const cat = config.categories.cart;
  let scheduled = 0;
  for (const ch of await consentedChannels(customerId, CHANNELS)) {
    if (missingConfig(config, "cart", ch).length) continue;
    const dueAt = new Date(now.getTime() + cat.delayMinutes! * 60_000);
    const names = clean.map((i) => i.productName);
    const ok = await insertSchedule({
      customerId,
      channel: ch,
      category: "cart",
      dedupKey: cartDedupKey(customerId, version, ch),
      payload: { cartVersion: version, productName: names.length > 1 ? `${names[0]} and ${names.length - 1} more` : names[0] },
      dueAt,
      expiresAt: new Date(dueAt.getTime() + cat.expiryHours! * 3_600_000),
    });
    if (ok) scheduled++;
  }
  return { version, scheduled };
}

/** An order was placed: the cart is converted and reminders about the bought products stop. */
export async function onOrderPlaced(order: { customerId?: string | null; email?: string | null; productIds: string[] }): Promise<void> {
  const pool = db();
  if (!pool) return;
  let customerId = order.customerId || null;
  if (!customerId && order.email) {
    const c = await pool.query("SELECT id FROM customers WHERE lower(email) = lower($1) LIMIT 1", [order.email]);
    customerId = c.rows[0]?.id || null;
  }
  if (!customerId) return;
  await pool.query("UPDATE cart_abandonment_event SET converted_at = now() WHERE customer_id = $1", [customerId]);
  await cancelQueued({ customerId, category: "cart" }, "customer ordered");
  for (const productId of new Set(order.productIds)) {
    await cancelQueued({ customerId, category: "interest", productId }, "customer ordered this product");
  }
}

/** Browser-notification broadcast to customers who opted in and have an active device. */
export async function createPushCampaign(params: { title: string; body: string; url?: string; actor: string; now?: Date }) {
  const pool = db();
  if (!pool) throw new Error("Browser notifications need the database.");
  const config = await getEngineConfig();
  const missing = globalMissing(config);
  if (missing.length) return { ok: false as const, error: `Finish the notification settings first: ${missing.join(", ")}.` };
  const now = params.now ?? new Date();
  const campaignId = `c${now.getTime().toString(36)}`;
  const recipients = await pool.query(
    `SELECT DISTINCT ps.customer_id FROM push_subscription ps
     WHERE ps.status = 'active' AND (
       SELECT status FROM communication_consent cc WHERE cc.customer_id = ps.customer_id AND cc.channel = 'browser_push' AND cc.purpose = 'reminders'
       ORDER BY recorded_at DESC, id DESC LIMIT 1) = 'granted'`
  );
  let queued = 0;
  for (const r of recipients.rows) {
    const ok = await insertSchedule({
      customerId: r.customer_id,
      channel: "browser_push",
      category: "campaign",
      dedupKey: campaignDedupKey(campaignId, r.customer_id, "browser_push"),
      payload: { title: params.title.slice(0, 80), body: params.body.slice(0, 200), url: safePath(params.url), campaignId, createdBy: params.actor },
      dueAt: now,
      // Browser push messages are held by the push service for up to 24 h (TTL), so a campaign older than that is dropped
      expiresAt: new Date(now.getTime() + 24 * 3_600_000),
    });
    if (ok) queued++;
  }
  return { ok: true as const, campaignId, queued };
}

function safePath(url: unknown): string {
  return typeof url === "string" && /^\/(?!\/)[\w\-./?=&%#]*$/.test(url) ? url : "/";
}

/* ───────────── Dispatch ───────────── */

export interface ProcessSummary {
  claimed: number;
  accepted: number;
  retried: number;
  failed: number;
  cancelled: number;
  expired: number;
  deferred: number;
  skipped?: string;
}

async function counts(customerId: string, now: Date): Promise<{ day: number; week: number }> {
  const res = await db()!.query(
    `SELECT
       COUNT(DISTINCT s.id) FILTER (WHERE a.attempted_at > $2::timestamptz - interval '1 day')::int AS day,
       COUNT(DISTINCT s.id) FILTER (WHERE a.attempted_at > $2::timestamptz - interval '7 days')::int AS week
     FROM notification_attempt a JOIN notification_schedule s ON s.id = a.schedule_id
     WHERE s.customer_id = $1 AND a.outcome = 'accepted'`,
    [customerId, now]
  );
  return { day: res.rows[0]?.day || 0, week: res.rows[0]?.week || 0 };
}

async function finish(id: number, status: "accepted" | "failed" | "cancelled" | "expired", reason: string | null) {
  await db()!.query(
    "UPDATE notification_schedule SET status = $2, status_reason = $3, completed_at = now(), locked_at = NULL, updated_at = now() WHERE id = $1",
    [id, status, reason]
  );
}

async function requeue(id: number, at: Date, reason: string, attempts?: number) {
  await db()!.query(
    `UPDATE notification_schedule SET status = 'queued', next_attempt_at = $2, status_reason = $3, locked_at = NULL, updated_at = now()
     ${attempts !== undefined ? ", attempts = $4" : ""} WHERE id = $1`,
    attempts !== undefined ? [id, at, reason, attempts] : [id, at, reason]
  );
}

async function recordAttempt(scheduleId: number, a: { ok: boolean; provider: string; httpStatus?: number; providerMessageId?: string; error?: string }) {
  const res = await db()!.query(
    `INSERT INTO notification_attempt (schedule_id, outcome, provider, provider_message_id, http_status, error)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [scheduleId, a.ok ? "accepted" : "failed", a.provider, a.providerMessageId ?? null, a.httpStatus ?? null, a.error?.slice(0, 1000) ?? null]
  );
  return Number(res.rows[0].id);
}

/**
 * Sends what is due. Safe to run from several workers at once: rows are claimed with
 * FOR UPDATE SKIP LOCKED, and a claim left behind by a crashed worker is released after 10 minutes.
 * Everything (consent, opt-out, order, cart, caps, quiet hours) is re-checked right before sending.
 */
export async function processDueNotifications(opts: { now?: Date; limit?: number } = {}): Promise<ProcessSummary> {
  const summary: ProcessSummary = { claimed: 0, accepted: 0, retried: 0, failed: 0, cancelled: 0, expired: 0, deferred: 0 };
  const pool = db();
  if (!pool) return { ...summary, skipped: "no database: automation runs only with PostgreSQL" };
  const now = opts.now ?? new Date();

  await pool.query(
    "UPDATE notification_schedule SET status = 'queued', locked_at = NULL WHERE status = 'sending' AND locked_at < $1::timestamptz - interval '10 minutes'",
    [now]
  );
  const claimed = await pool.query(
    `UPDATE notification_schedule SET status = 'sending', locked_at = $1, updated_at = now()
     WHERE id IN (SELECT id FROM notification_schedule WHERE status = 'queued' AND next_attempt_at <= $1
                  ORDER BY next_attempt_at LIMIT $2 FOR UPDATE SKIP LOCKED)
     RETURNING *`,
    [now, Math.min(opts.limit ?? 50, 200)]
  );
  summary.claimed = claimed.rowCount || 0;
  if (!summary.claimed) return summary;

  const config = await getEngineConfig();
  const wa = whatsAppStatus();
  const push = webPushStatus();

  for (const s of claimed.rows as Row[]) {
    const id = Number(s.id);
    try {
      const customer = (await pool.query("SELECT id, name, email, phone FROM customers WHERE id = $1", [s.customer_id])).rows[0];
      if (!customer) {
        await finish(id, "cancelled", "customer no longer exists");
        summary.cancelled++;
        continue;
      }
      const channel = s.channel as Channel;
      const subs =
        channel === "browser_push"
          ? (await pool.query("SELECT id, endpoint, p256dh, auth FROM push_subscription WHERE customer_id = $1 AND status = 'active'", [customer.id])).rows
          : [];
      const channelReady = channel === "whatsapp" ? wa.configured && Boolean(toWhatsAppNumber(customer.phone)) : push.configured && subs.length > 0;

      let cart: { version: number; empty: boolean; cleared: boolean; converted: boolean } | undefined;
      if (s.category === "cart") {
        const c = (await pool.query("SELECT items, version, cleared_at, converted_at FROM cart_abandonment_event WHERE customer_id = $1", [customer.id])).rows[0];
        if (c) cart = { version: Number(c.version), empty: !(c.items as unknown[]).length, cleared: Boolean(c.cleared_at), converted: Boolean(c.converted_at) };
      }
      let purchasedSince = false;
      if (s.category === "interest" && s.payload?.productId) {
        const bought = await pool.query(
          `SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id
           WHERE (o.customer_id = $1 OR lower(o.customer_email) = lower($2)) AND i.product_id = $3 AND o.created_at >= $4 LIMIT 1`,
          [customer.id, customer.email || "", s.payload.productId, s.payload.viewedAt || s.created_at]
        );
        purchasedSince = (bought.rowCount || 0) > 0;
      }
      const sent = await counts(customer.id, now);

      const decision = decideDispatch({
        now,
        schedule: {
          category: s.category,
          channel,
          expiresAt: new Date(s.expires_at),
          attempts: Number(s.attempts),
          cartVersion: s.payload?.cartVersion !== undefined ? Number(s.payload.cartVersion) : undefined,
        },
        config,
        consent: await getConsentState(customer.id, channel),
        preferenceEnabled: await preferenceEnabled(customer.id, s.category),
        channelReady,
        cart,
        purchasedSince,
        sentLastDay: sent.day,
        sentLastWeek: sent.week,
      });

      if (decision.action === "cancel") {
        await finish(id, "cancelled", decision.reason);
        summary.cancelled++;
        continue;
      }
      if (decision.action === "expire") {
        await finish(id, "expired", decision.reason);
        summary.expired++;
        continue;
      }
      if (decision.action === "fail") {
        await finish(id, "failed", decision.reason);
        summary.failed++;
        continue;
      }
      if (decision.action === "defer") {
        await requeue(id, decision.until, decision.reason);
        summary.deferred++;
        continue;
      }

      // Send
      const attempts = Number(s.attempts) + 1;
      const vars = {
        firstName: firstName(customer.name),
        productName: String(s.payload?.productName || ""),
        link:
          s.category === "cart"
            ? `${siteUrl()}/cart`
            : s.category === "campaign"
            ? `${siteUrl()}${safePath(s.payload?.url)}`
            : `${siteUrl()}/product/${encodeURIComponent(String(s.payload?.productSlug || s.payload?.productId || ""))}`,
      };
      let accepted = false;
      let lastStatus: number | undefined;
      let lastError: string | undefined;

      if (channel === "whatsapp") {
        const template = config.categories[s.category as "cart"]?.whatsappTemplate;
        const out = template
          ? await sendWhatsAppTemplate({ to: customer.phone, template, values: template.params.map((p) => vars[p]) })
          : { ok: false, error: "No WhatsApp template configured" };
        await recordAttempt(id, { ...out, provider: "whatsapp_cloud" });
        accepted = out.ok;
        lastStatus = out.httpStatus;
        lastError = out.error;
      } else {
        const cat = s.category === "campaign" ? null : config.categories[s.category as "cart"];
        const title = s.category === "campaign" ? String(s.payload?.title || SITE_CONFIG.name) : fillText(cat?.pushTitle || "", vars);
        const body = s.category === "campaign" ? String(s.payload?.body || "") : fillText(cat?.pushBody || "", vars);
        let gone = 0;
        for (const sub of subs) {
          const attemptId = await recordAttempt(id, { ok: false, provider: "web_push", error: "sending" });
          const out = await sendWebPush(sub, {
            title,
            body,
            url: vars.link.replace(siteUrl(), "") || "/",
            aid: attemptId,
            sig: purposeToken("push-click", String(attemptId)),
          });
          await pool.query("UPDATE notification_attempt SET outcome = $2, http_status = $3, error = $4 WHERE id = $1", [
            attemptId,
            out.ok ? "accepted" : "failed",
            out.httpStatus ?? null,
            out.ok ? null : out.error?.slice(0, 1000) ?? null,
          ]);
          if (out.ok) {
            accepted = true;
            await pool.query("UPDATE push_subscription SET last_success_at = now(), failure_count = 0 WHERE id = $1", [sub.id]);
          } else {
            lastStatus = out.httpStatus;
            lastError = out.error;
            if (isExpiredPushStatus(out.httpStatus)) gone++;
            await pool.query(
              `UPDATE push_subscription SET last_failure_at = now(), failure_count = failure_count + 1,
                 status = CASE WHEN $2 THEN 'expired' ELSE status END WHERE id = $1`,
              [sub.id, isExpiredPushStatus(out.httpStatus)]
            );
          }
        }
        // Every device of this customer is gone: nothing to retry
        if (!accepted && subs.length > 0 && gone === subs.length) lastStatus = 410;
      }

      if (accepted) {
        await db()!.query("UPDATE notification_schedule SET attempts = $2 WHERE id = $1", [id, attempts]);
        await finish(id, "accepted", null);
        summary.accepted++;
        continue;
      }
      const next = afterFailure({ attempts, config, httpStatus: lastStatus, now, expiresAt: new Date(s.expires_at) });
      if (next.action === "retry") {
        await requeue(id, next.at, `retrying after: ${lastError || "send failed"}`.slice(0, 200), attempts);
        summary.retried++;
      } else {
        await db()!.query("UPDATE notification_schedule SET attempts = $2 WHERE id = $1", [id, attempts]);
        await finish(id, "failed", `${next.reason}${lastError ? `: ${lastError}` : ""}`.slice(0, 200));
        summary.failed++;
      }
    } catch (err) {
      // Unexpected error: release the claim so the row is retried on the next run
      await requeue(id, new Date(now.getTime() + 15 * 60_000), `error: ${err instanceof Error ? err.message : "unknown"}`.slice(0, 200)).catch(() => {});
      summary.deferred++;
    }
  }
  return summary;
}

/* ───────────── Provider callbacks ───────────── */

/** WhatsApp delivery receipts. Status never moves backwards (read > delivered > sent); failed is final. */
export async function applyWhatsAppStatus(providerMessageId: string, status: string, at: Date): Promise<boolean> {
  const pool = db();
  if (!pool || !["sent", "delivered", "read", "failed"].includes(status)) return false;
  const res = await pool.query(
    `UPDATE notification_attempt SET delivery_status = $2, delivery_updated_at = $3
     WHERE provider = 'whatsapp_cloud' AND provider_message_id = $1 AND (
       delivery_status IS NULL OR
       (delivery_status <> 'failed' AND array_position(ARRAY['sent','delivered','read'], $2) > array_position(ARRAY['sent','delivered','read'], delivery_status)) OR
       ($2 = 'failed' AND delivery_status = 'sent'))`,
    [providerMessageId, status, at]
  );
  return (res.rowCount || 0) > 0;
}

/** A STOP reply from a number withdraws WhatsApp consent for every customer with that number. */
export async function withdrawWhatsAppByPhone(fromWaNumber: string): Promise<number> {
  const pool = db();
  if (!pool) return 0;
  const target = toWhatsAppNumber(fromWaNumber);
  if (!target) return 0;
  const customers = await pool.query("SELECT id, phone FROM customers WHERE phone IS NOT NULL");
  let n = 0;
  for (const c of customers.rows) {
    if (toWhatsAppNumber(c.phone) === target) {
      await recordConsent({ customerId: c.id, channel: "whatsapp", status: "withdrawn", source: "whatsapp_stop", contact: target });
      n++;
    }
  }
  return n;
}

export async function recordPushClick(attemptId: number): Promise<boolean> {
  const pool = db();
  if (!pool) return false;
  const res = await pool.query("UPDATE notification_attempt SET clicked_at = COALESCE(clicked_at, now()) WHERE id = $1 AND provider = 'web_push'", [attemptId]);
  return (res.rowCount || 0) > 0;
}

/* ───────────── Admin overview ───────────── */

export async function getEngineOverview() {
  const config = await getEngineConfig();
  const readiness: Record<string, Record<Channel, string[]>> = {};
  for (const cat of REMINDER_CATEGORIES) {
    readiness[cat] = { whatsapp: missingConfig(config, cat, "whatsapp"), browser_push: missingConfig(config, cat, "browser_push") };
  }
  const providers = { whatsapp: whatsAppStatus(), webPush: webPushStatus() };
  const pool = db();
  if (!pool) return { database: false, config, readiness, providers, globalMissing: globalMissing(config) };

  const [byStatus, consents, schedules, attempts, devices] = await Promise.all([
    pool.query("SELECT category, channel, status, COUNT(*)::int AS n FROM notification_schedule GROUP BY 1, 2, 3"),
    pool.query(
      `SELECT channel, status, COUNT(*)::int AS n FROM (
         SELECT DISTINCT ON (customer_id, channel) customer_id, channel, status FROM communication_consent
         WHERE purpose = 'reminders' ORDER BY customer_id, channel, recorded_at DESC, id DESC) latest GROUP BY 1, 2`
    ),
    pool.query(
      `SELECT s.id, s.category, s.channel, s.status, s.status_reason, s.due_at, s.next_attempt_at, s.attempts, s.payload, c.name AS customer_name
       FROM notification_schedule s LEFT JOIN customers c ON c.id = s.customer_id ORDER BY s.updated_at DESC LIMIT 100`
    ),
    pool.query(
      `SELECT a.id, a.attempted_at, a.outcome, a.provider, a.http_status, a.error, a.delivery_status, a.clicked_at, s.category, s.channel, c.name AS customer_name
       FROM notification_attempt a JOIN notification_schedule s ON s.id = a.schedule_id LEFT JOIN customers c ON c.id = s.customer_id
       ORDER BY a.attempted_at DESC LIMIT 100`
    ),
    pool.query("SELECT status, COUNT(*)::int AS n FROM push_subscription GROUP BY 1"),
  ]);
  return {
    database: true,
    config,
    readiness,
    globalMissing: globalMissing(config),
    providers,
    scheduleCounts: byStatus.rows,
    consentCounts: consents.rows,
    pushDevices: devices.rows,
    schedules: schedules.rows,
    attempts: attempts.rows,
  };
}

/**
 * Which channels the storefront may offer: the provider is configured and at least one reminder
 * type is fully set up for it. Customers are never asked for consent to something that can't run.
 */
export async function channelAvailability(): Promise<Record<Channel, boolean>> {
  if (!db()) return { whatsapp: false, browser_push: false };
  const config = await getEngineConfig();
  const ready = (ch: Channel) => REMINDER_CATEGORIES.some((cat) => missingConfig(config, cat, ch).length === 0);
  return {
    whatsapp: whatsAppStatus().configured && ready("whatsapp"),
    browser_push: webPushStatus().configured && ready("browser_push"),
  };
}

/** Reminder types that can run on at least one available channel (what the customer can choose between). */
export async function activeReminderTypes(): Promise<Array<"cart" | "interest" | "repeat">> {
  if (!db()) return [];
  const [config, available] = [await getEngineConfig(), await channelAvailability()];
  return REMINDER_CATEGORIES.filter((cat) => CHANNELS.some((ch) => available[ch] && missingConfig(config, cat, ch).length === 0));
}
