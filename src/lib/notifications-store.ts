import fs from "fs";
import path from "path";
import {
  BrowserPushCampaign,
  CartAbandonmentRecord,
  NonPurchasedEvent,
  NotificationCategory,
  NotificationLogItem,
  NotificationSettings,
  PushSubscriptionRecord,
  ResaleCycleRecord,
} from "@/types";
import { getDbPool } from "./db";
import {
  buildWhatsAppDeepLink,
  renderNotificationTemplate,
  sendWhatsAppMessage,
} from "./whatsapp-service";
import { SITE_CONFIG } from "./site-config";
import { jsonWritesAllowed } from "./data-mode";
import { log, logFailure } from "./logger";

const DATA_FILE = path.join(process.cwd(), "src", "data", "notifications-data.json");

interface NotificationsDataStore {
  settings: NotificationSettings;
  nonPurchased: NonPurchasedEvent[];
  cartAbandonments: CartAbandonmentRecord[];
  pushSubscriptions: PushSubscriptionRecord[];
  browserCampaigns: BrowserPushCampaign[];
  resaleCycles: ResaleCycleRecord[];
  logs: NotificationLogItem[];
}

const DEFAULT_SETTINGS: NotificationSettings = {
  whatsapp: {
    provider: "provision",
    apiKey: "",
    phoneNumberId: "",
    businessAccountId: "",
    webhookUrl: "",
    // PENDING client confirmation: widgets stay hidden while these are empty
    floatingWhatsappNumber: "",
    floatingCallNumber: "",
    showFloatingWidgets: true,
    defaultGreeting: "Hi Dr Beppy's! I would like help choosing natural care essentials.",
  },
  nonPurchased: {
    enabled: true,
    delayHours: 4,
    cooldownHours: 48,
    template:
      "Hi {{customerName}}, you checked out {{productName}} on Dr Beppy's! It's handcrafted & ready for you — order yours now: {{productUrl}}",
  },
  browserPush: {
    enabled: true,
    autoPromptLoggedIn: true,
    vapidPublicKey: "",
    vapidPrivateKey: "",
    welcomeTitle: "Dr Beppy's Ritual Updates",
    welcomeBody: "Get order updates and cart reminders.",
  },
  cartAbandonment: {
    enabled: true,
    delayMinutes: 60,
    template:
      "Hi {{customerName}}, {{productName}} is waiting in the cart for you at Dr Beppy's! Complete your order easily here: {{cartUrl}}",
  },
  resaleReminder: {
    enabled: true,
    defaultRemindDaysBefore: 5,
    template:
      "Hi {{customerName}}, your {{productName}} (purchased on {{purchaseDate}}) is about to finish soon! Reorder now for uninterrupted care: {{productUrl}}",
  },
};

/**
 * Provider secrets are never stored in or returned from these settings: they live only in the server
 * environment (WHATSAPP_ACCESS_TOKEN, VAPID_PRIVATE_KEY). Any value saved by older versions is dropped here.
 */
function mergeSettings(raw?: Partial<NotificationSettings>): NotificationSettings {
  return {
    whatsapp: { ...DEFAULT_SETTINGS.whatsapp, ...(raw?.whatsapp || {}), apiKey: "" },
    nonPurchased: { ...DEFAULT_SETTINGS.nonPurchased, ...(raw?.nonPurchased || {}) },
    browserPush: { ...DEFAULT_SETTINGS.browserPush, ...(raw?.browserPush || {}), vapidPrivateKey: "" },
    cartAbandonment: { ...DEFAULT_SETTINGS.cartAbandonment, ...(raw?.cartAbandonment || {}) },
    resaleReminder: { ...DEFAULT_SETTINGS.resaleReminder, ...(raw?.resaleReminder || {}) },
  };
}

function readDataFile(): NotificationsDataStore {
  const empty: NotificationsDataStore = {
    settings: mergeSettings(),
    nonPurchased: [],
    cartAbandonments: [],
    pushSubscriptions: [],
    browserCampaigns: [],
    resaleCycles: [],
    logs: [],
  };
  try {
    if (!fs.existsSync(DATA_FILE)) return empty;
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf-8") || "{}");
    return {
      settings: mergeSettings(parsed.settings),
      nonPurchased: Array.isArray(parsed.nonPurchased) ? parsed.nonPurchased : [],
      cartAbandonments: Array.isArray(parsed.cartAbandonments) ? parsed.cartAbandonments : [],
      pushSubscriptions: Array.isArray(parsed.pushSubscriptions) ? parsed.pushSubscriptions : [],
      browserCampaigns: Array.isArray(parsed.browserCampaigns) ? parsed.browserCampaigns : [],
      resaleCycles: Array.isArray(parsed.resaleCycles) ? parsed.resaleCycles : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
    };
  } catch {
    return empty;
  }
}

function writeDataFile(data: NotificationsDataStore): void {
  // Legacy store: never written when a database is configured (the engine in notification-engine.ts owns that data)
  if (!jsonWritesAllowed()) return;
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf-8");
  } catch (err) {
    log.error("notifications-store", err, { message: "Failed to write notifications-data.json" });
  }
}

export async function getNotificationSettingsFromDb(): Promise<NotificationSettings> {
  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query("SELECT settings_json FROM notification_settings WHERE id = 1 LIMIT 1");
      if (res.rows.length > 0 && res.rows[0].settings_json) {
        return mergeSettings(res.rows[0].settings_json);
      }
    } catch {}
  }
  return readDataFile().settings;
}

export async function updateNotificationSettingsInDb(
  updates: Partial<NotificationSettings>
): Promise<NotificationSettings> {
  const store = readDataFile();
  const merged = mergeSettings({
    whatsapp: { ...store.settings.whatsapp, ...(updates.whatsapp || {}) },
    nonPurchased: { ...store.settings.nonPurchased, ...(updates.nonPurchased || {}) },
    browserPush: { ...store.settings.browserPush, ...(updates.browserPush || {}) },
    cartAbandonment: { ...store.settings.cartAbandonment, ...(updates.cartAbandonment || {}) },
    resaleReminder: { ...store.settings.resaleReminder, ...(updates.resaleReminder || {}) },
  });
  store.settings = merged;
  writeDataFile(store);

  const pool = getDbPool();
  if (pool) {
    try {
      await pool.query(
        `INSERT INTO notification_settings (id, settings_json, updated_at)
         VALUES (1, $1::jsonb, CURRENT_TIMESTAMP)
         ON CONFLICT (id) DO UPDATE SET settings_json = EXCLUDED.settings_json, updated_at = CURRENT_TIMESTAMP`,
        [JSON.stringify(merged)]
      );
    } catch (err) {
      log.error("notifications-store", err, { message: "Failed to save notification settings to Postgres" });
    }
  }
  return merged;
}

export function getPublicWidgetSettings(settings: NotificationSettings) {
  return {
    showFloatingWidgets: settings.whatsapp.showFloatingWidgets,
    floatingWhatsappNumber: settings.whatsapp.floatingWhatsappNumber,
    floatingCallNumber: settings.whatsapp.floatingCallNumber,
    defaultGreeting: settings.whatsapp.defaultGreeting,
    browserPushEnabled: settings.browserPush.enabled,
    autoPromptLoggedIn: settings.browserPush.autoPromptLoggedIn,
    vapidPublicKey: settings.browserPush.vapidPublicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "",
    welcomeTitle: settings.browserPush.welcomeTitle,
    welcomeBody: settings.browserPush.welcomeBody,
  };
}

function appendLog(store: NotificationsDataStore, entry: Omit<NotificationLogItem, "id" | "createdAt">) {
  const item: NotificationLogItem = {
    ...entry,
    id: `nlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };
  store.logs.unshift(item);
  store.logs = store.logs.slice(0, 200);
  const pool = getDbPool();
  if (pool) {
    pool
      .query(
        `INSERT INTO notification_logs (id, channel, category, recipient_name, recipient_contact, product_name, message_preview, status, mode, wa_deep_link, error_message, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          item.id,
          item.channel,
          item.category,
          item.recipientName,
          item.recipientContact,
          item.productName || null,
          item.messagePreview,
          item.status,
          item.mode,
          item.waDeepLink || null,
          item.errorMessage || null,
          item.createdAt,
        ]
      )
      .catch(logFailure("notifications.log_write_failed"));
  }
  return item;
}

export async function createManualResaleCycle(input: {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  productId: string;
  productName: string;
  productSlug?: string;
  purchaseDate?: string;
  usageDurationDays: number;
  remindDaysBefore?: number;
}): Promise<ResaleCycleRecord> {
  const store = readDataFile();
  const purchaseMs = input.purchaseDate ? new Date(input.purchaseDate).getTime() : Date.now();
  const days = Math.max(1, Number(input.usageDurationDays || 90));
  const before = Math.max(0, Number(input.remindDaysBefore ?? store.settings.resaleReminder.defaultRemindDaysBefore ?? 5));
  const dueMs = purchaseMs + days * 86400_000;
  const remMs = Math.max(purchaseMs, dueMs - before * 86400_000);

  const cycle: ResaleCycleRecord = {
    id: `resale-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    orderId: `MANUAL-${Date.now().toString().slice(-5)}`,
    customerName: input.customerName.trim() || "Valued Customer",
    customerPhone: input.customerPhone.trim(),
    customerEmail: input.customerEmail?.trim(),
    productId: input.productId,
    productName: input.productName,
    productSlug: input.productSlug || "",
    purchaseDate: new Date(purchaseMs).toISOString(),
    usageDurationDays: days,
    remindDaysBefore: before,
    dueDate: new Date(dueMs).toISOString(),
    reminderDate: new Date(remMs).toISOString(),
    status: remMs <= Date.now() ? "due" : "scheduled",
  };
  store.resaleCycles.unshift(cycle);
  writeDataFile(store);
  return cycle;
}

/**
 * Returns full dashboard state for Admin > Notifications sub-pages.
 */
export async function getNotificationsDashboardData() {
  const settings = await getNotificationSettingsFromDb();
  const store = readDataFile();
  const now = Date.now();

  // Promote any resale cycles whose reminderDate has passed to "due"
  let changed = false;
  for (const rc of store.resaleCycles) {
    if (rc.status === "scheduled" && new Date(rc.reminderDate).getTime() <= now) {
      rc.status = "due";
      changed = true;
    }
  }
  if (changed) writeDataFile(store);

  return {
    settings,
    nonPurchased: store.nonPurchased,
    cartAbandonments: store.cartAbandonments,
    pushSubscriptions: store.pushSubscriptions,
    browserCampaigns: store.browserCampaigns,
    resaleCycles: store.resaleCycles,
    logs: store.logs,
  };
}

/**
 * Sends a single WhatsApp reminder immediately for one record in nonPurchased, cartAbandonments, or resaleCycles.
 */
export async function dispatchSingleWhatsAppReminder(
  category: Exclude<NotificationCategory, "browser">,
  recordId: string
) {
  const store = readDataFile();
  const settings = await getNotificationSettingsFromDb();
  const baseUrl = SITE_CONFIG.url.replace(/\/$/, "");

  if (category === "non_purchased") {
    const rec = store.nonPurchased.find((r) => r.id === recordId);
    if (!rec) return { ok: false, error: "Record not found" };
    const message = renderNotificationTemplate(settings.nonPurchased.template, {
      customerName: rec.customerName,
      productName: rec.productName,
      productPrice: rec.productPrice,
      productUrl: `${baseUrl}/product/${rec.productSlug || rec.productId}`,
      storeName: SITE_CONFIG.name,
    });
    const res = await sendWhatsAppMessage({
      toPhone: rec.customerPhone,
      message,
      waConfig: settings.whatsapp,
    });
    rec.status = res.ok ? "sent" : "failed";
    rec.reminderSentAt = res.ok ? new Date().toISOString() : undefined;
    rec.lastError = res.error;
    const log = appendLog(store, {
      channel: "whatsapp",
      category: "non_purchased",
      recipientName: rec.customerName,
      recipientContact: rec.customerPhone,
      productName: rec.productName,
      messagePreview: message,
      status: res.status,
      mode: res.mode,
      waDeepLink: res.waDeepLink,
      errorMessage: res.error,
    });
    writeDataFile(store);
    return { ...res, log, record: rec };
  }

  if (category === "cart") {
    const rec = store.cartAbandonments.find((r) => r.id === recordId);
    if (!rec) return { ok: false, error: "Cart record not found" };
    const primaryNames = rec.items.map((i) => i.productName).join(", ");
    const message = renderNotificationTemplate(settings.cartAbandonment.template, {
      customerName: rec.customerName,
      productName: primaryNames || "your selected items",
      subtotal: rec.subtotal,
      cartUrl: `${baseUrl}/cart`,
      storeName: SITE_CONFIG.name,
    });
    const res = await sendWhatsAppMessage({
      toPhone: rec.customerPhone,
      message,
      waConfig: settings.whatsapp,
    });
    rec.status = res.ok ? "sent" : "failed";
    rec.reminderSentAt = res.ok ? new Date().toISOString() : undefined;
    rec.lastError = res.error;
    const log = appendLog(store, {
      channel: "whatsapp",
      category: "cart",
      recipientName: rec.customerName,
      recipientContact: rec.customerPhone,
      productName: primaryNames,
      messagePreview: message,
      status: res.status,
      mode: res.mode,
      waDeepLink: res.waDeepLink,
      errorMessage: res.error,
    });
    writeDataFile(store);
    return { ...res, log, record: rec };
  }

  // resale
  const rec = store.resaleCycles.find((r) => r.id === recordId);
  if (!rec) return { ok: false, error: "Resale cycle record not found" };
  const daysRemaining = Math.max(
    0,
    Math.ceil((new Date(rec.dueDate).getTime() - Date.now()) / 86400_000)
  );
  const message = renderNotificationTemplate(settings.resaleReminder.template, {
    customerName: rec.customerName,
    productName: rec.productName,
    purchaseDate: new Date(rec.purchaseDate).toLocaleDateString("en-IN"),
    dueDate: new Date(rec.dueDate).toLocaleDateString("en-IN"),
    daysRemaining,
    productUrl: rec.productSlug ? `${baseUrl}/product/${rec.productSlug}` : `${baseUrl}/shop`,
    storeName: SITE_CONFIG.name,
  });
  const res = await sendWhatsAppMessage({
    toPhone: rec.customerPhone,
    message,
    waConfig: settings.whatsapp,
  });
  rec.status = res.ok ? "sent" : "scheduled";
  rec.reminderSentAt = res.ok ? new Date().toISOString() : undefined;
  rec.lastError = res.error;
  const log = appendLog(store, {
    channel: "whatsapp",
    category: "resale",
    recipientName: rec.customerName,
    recipientContact: rec.customerPhone,
    productName: rec.productName,
    messagePreview: message,
    status: res.status,
    mode: res.mode,
    waDeepLink: res.waDeepLink,
    errorMessage: res.error,
  });
  writeDataFile(store);
  return { ...res, log, record: rec };
}

export function buildPreviewWaLink(phone: string, message: string): string {
  return buildWhatsAppDeepLink(phone, message);
}

