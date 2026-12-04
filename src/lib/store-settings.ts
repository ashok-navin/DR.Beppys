import fs from "fs";
import path from "path";
import { optionalAmount } from "./delivery-rules";
import { getDbPool } from "./db";
import { jsonWritesAllowed, rethrowIfDatabaseRequired } from "./data-mode";
import { log } from "./logger";

export interface StoreSettings {
  storeName: string;
  storeEmail: string;
  storePhone: string;
  storeAddress: string;
  shopTimings: string;
  // SMTP Email Server settings
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  senderName?: string;
  // Delivery & shipping tiers. Empty until the client confirms them in Admin > Settings:
  // no fee is ever guessed, and orders are refused while delivery isn't set up.
  tier1MaxAmount?: number;     // orders up to this amount pay tier 1
  tier1DeliveryFee?: number;
  tier2MaxAmount?: number;
  tier2DeliveryFee?: number;   // orders above tier 1 (and below free shipping) pay tier 2
  freeShippingMinAmount?: number; // optional: orders at or above this ship free
}

const SETTINGS_FILE = path.join(process.cwd(), "src", "data", "store-settings.json");

const DEFAULT_SETTINGS: StoreSettings = {
  storeName: "Dr Beppy's",
  // Contact details are PENDING client confirmation. Empty values are hidden on the storefront.
  storeEmail: "",
  storePhone: "",
  storeAddress: "",
  shopTimings: "",
  smtpHost: "smtp.gmail.com",
  smtpPort: 465,
  smtpUser: "",
  smtpPass: "",
  senderName: "Dr Beppy's",
  // Delivery tiers are PENDING client confirmation (Master Doc §16): left empty, set in Admin > Settings.
};

export { optionalAmount, isDeliveryConfigured, freeShippingMin, calculateDeliveryCharge } from "./delivery-rules";

export function mapDbRowToStoreSettings(row: any): StoreSettings {
  return {
    storeName: row.store_name || DEFAULT_SETTINGS.storeName,
    storeEmail: row.store_email || DEFAULT_SETTINGS.storeEmail,
    storePhone: row.store_phone || DEFAULT_SETTINGS.storePhone,
    storeAddress: row.store_address || DEFAULT_SETTINGS.storeAddress,
    shopTimings: row.shop_timings || DEFAULT_SETTINGS.shopTimings,
    smtpHost: row.smtp_host || DEFAULT_SETTINGS.smtpHost,
    smtpPort: row.smtp_port ? Number(row.smtp_port) : DEFAULT_SETTINGS.smtpPort,
    smtpUser: row.smtp_user || "",
    smtpPass: row.smtp_pass || "",
    senderName: row.sender_name || DEFAULT_SETTINGS.senderName,
    tier1MaxAmount: optionalAmount(row.tier1_max_amount),
    tier1DeliveryFee: optionalAmount(row.tier1_delivery_fee),
    tier2MaxAmount: optionalAmount(row.tier2_max_amount),
    tier2DeliveryFee: optionalAmount(row.tier2_delivery_fee),
    freeShippingMinAmount: optionalAmount(row.free_shipping_min_amount),
  };
}

export async function getStoreSettingsFromDb(): Promise<StoreSettings> {
  const fallback = getStoreSettings();
  try {
    const pool = getDbPool();
    if (pool) {
      const res = await pool.query("SELECT * FROM store_settings WHERE id = 1 LIMIT 1");
      let baseSettings = fallback;

      if (res.rows.length > 0) {
        baseSettings = mapDbRowToStoreSettings(res.rows[0]);
      }

      // Check if shipping_settings table has overrides
      try {
        const shipRes = await pool.query("SELECT * FROM shipping_settings WHERE id = 1 LIMIT 1");
        if (shipRes.rows.length > 0) {
          const sRow = shipRes.rows[0];
          baseSettings.tier1MaxAmount = optionalAmount(sRow.tier1_max_amount) ?? baseSettings.tier1MaxAmount;
          baseSettings.tier1DeliveryFee = optionalAmount(sRow.tier1_delivery_fee) ?? baseSettings.tier1DeliveryFee;
          baseSettings.tier2MaxAmount = optionalAmount(sRow.tier2_max_amount) ?? baseSettings.tier2MaxAmount;
          baseSettings.tier2DeliveryFee = optionalAmount(sRow.tier2_delivery_fee) ?? baseSettings.tier2DeliveryFee;
          baseSettings.freeShippingMinAmount = optionalAmount(sRow.free_shipping_min_amount) ?? baseSettings.freeShippingMinAmount;
        }
      } catch {}

      return baseSettings;
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("store-settings", err.message, { message: "store-settings getStoreSettingsFromDb error" });
  }
  return fallback;
}

export async function updateStoreSettingsInDb(updates: Partial<StoreSettings>): Promise<StoreSettings> {
  const current = await getStoreSettingsFromDb();
  const s: StoreSettings = { ...current, ...updates };

  // Always update JSON file synchronously
  updateStoreSettings(s);

  try {
    const pool = getDbPool();
    if (pool) {
      // 1. Save shipping tiers into shipping_settings (schema: db/migrations; single statement so parameters work)
      try {
        await pool.query(`
          INSERT INTO shipping_settings (id, tier1_max_amount, tier1_delivery_fee, tier2_max_amount, tier2_delivery_fee, free_shipping_min_amount, updated_at)
          VALUES (1, $1, $2, $3, $4, $5, CURRENT_TIMESTAMP)
          ON CONFLICT (id) DO UPDATE SET
            tier1_max_amount = EXCLUDED.tier1_max_amount,
            tier1_delivery_fee = EXCLUDED.tier1_delivery_fee,
            tier2_max_amount = EXCLUDED.tier2_max_amount,
            tier2_delivery_fee = EXCLUDED.tier2_delivery_fee,
            free_shipping_min_amount = EXCLUDED.free_shipping_min_amount,
            updated_at = CURRENT_TIMESTAMP;
        `, [
          optionalAmount(s.tier1MaxAmount) ?? null,
          optionalAmount(s.tier1DeliveryFee) ?? null,
          optionalAmount(s.tier2MaxAmount) ?? null,
          optionalAmount(s.tier2DeliveryFee) ?? null,
          optionalAmount(s.freeShippingMinAmount) ?? null,
        ]);
      } catch (shipErr: any) {
        log.error("store-settings", shipErr.message, { message: "shipping_settings save error" });
      }

      // 2. Check if store_settings has tier1_max_amount column
      let hasTierColumns = false;
      try {
        const colCheck = await pool.query(
          "SELECT column_name FROM information_schema.columns WHERE table_name = 'store_settings' AND column_name = 'tier1_max_amount' LIMIT 1"
        );
        hasTierColumns = colCheck.rows.length > 0;
      } catch {}

      if (hasTierColumns) {
        // Full update including tier columns
        await pool.query(`
          INSERT INTO store_settings (id, store_name, store_email, store_phone, store_address, shop_timings, smtp_host, smtp_port, smtp_user, smtp_pass, sender_name, tier1_max_amount, tier1_delivery_fee, tier2_max_amount, tier2_delivery_fee, free_shipping_min_amount, updated_at)
          VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, CURRENT_TIMESTAMP)
          ON CONFLICT (id) DO UPDATE SET
            store_name = EXCLUDED.store_name,
            store_email = EXCLUDED.store_email,
            store_phone = EXCLUDED.store_phone,
            store_address = EXCLUDED.store_address,
            shop_timings = EXCLUDED.shop_timings,
            smtp_host = EXCLUDED.smtp_host,
            smtp_port = EXCLUDED.smtp_port,
            smtp_user = EXCLUDED.smtp_user,
            smtp_pass = EXCLUDED.smtp_pass,
            sender_name = EXCLUDED.sender_name,
            tier1_max_amount = EXCLUDED.tier1_max_amount,
            tier1_delivery_fee = EXCLUDED.tier1_delivery_fee,
            tier2_max_amount = EXCLUDED.tier2_max_amount,
            tier2_delivery_fee = EXCLUDED.tier2_delivery_fee,
            free_shipping_min_amount = EXCLUDED.free_shipping_min_amount,
            updated_at = CURRENT_TIMESTAMP;
        `, [
          s.storeName,
          s.storeEmail,
          s.storePhone,
          s.storeAddress,
          s.shopTimings,
          s.smtpHost || "smtp.gmail.com",
          s.smtpPort || 465,
          s.smtpUser || null,
          s.smtpPass || null,
          s.senderName || "Dr Beppy's",
          optionalAmount(s.tier1MaxAmount) ?? null,
          optionalAmount(s.tier1DeliveryFee) ?? null,
          optionalAmount(s.tier2MaxAmount) ?? null,
          optionalAmount(s.tier2DeliveryFee) ?? null,
          optionalAmount(s.freeShippingMinAmount) ?? null,
        ]);
      } else {
        // Safe update with only the standard columns guaranteed to exist
        await pool.query(`
          INSERT INTO store_settings (id, store_name, store_email, store_phone, store_address, shop_timings, smtp_host, smtp_port, smtp_user, smtp_pass, sender_name, updated_at)
          VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CURRENT_TIMESTAMP)
          ON CONFLICT (id) DO UPDATE SET
            store_name = EXCLUDED.store_name,
            store_email = EXCLUDED.store_email,
            store_phone = EXCLUDED.store_phone,
            store_address = EXCLUDED.store_address,
            shop_timings = EXCLUDED.shop_timings,
            smtp_host = EXCLUDED.smtp_host,
            smtp_port = EXCLUDED.smtp_port,
            smtp_user = EXCLUDED.smtp_user,
            smtp_pass = EXCLUDED.smtp_pass,
            sender_name = EXCLUDED.sender_name,
            updated_at = CURRENT_TIMESTAMP;
        `, [
          s.storeName,
          s.storeEmail,
          s.storePhone,
          s.storeAddress,
          s.shopTimings,
          s.smtpHost || "smtp.gmail.com",
          s.smtpPort || 465,
          s.smtpUser || null,
          s.smtpPass || null,
          s.senderName || "Dr Beppy's",
        ]);
      }

      return s;
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("store-settings", err.message, { message: "store-settings updateStoreSettingsInDb error" });
  }

  return s;
}

// ================= Legacy File Helpers (Fallback Only) =================
export function getStoreSettings(): StoreSettings {
  try {
    if (!fs.existsSync(SETTINGS_FILE)) {
      return DEFAULT_SETTINGS;
    }
    const raw = fs.readFileSync(SETTINGS_FILE, "utf-8");
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch (error) {
    log.error("store-settings", error, { message: "Failed to read store settings" });
    return DEFAULT_SETTINGS;
  }
}

export function updateStoreSettings(updates: Partial<StoreSettings>): StoreSettings {
  try {
    const current = getStoreSettings();
    const updated: StoreSettings = { ...current, ...updates };
    const dir = path.dirname(SETTINGS_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (jsonWritesAllowed()) {
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(updated, null, 2), "utf-8");
    }
    return updated;
  } catch (error) {
    log.error("store-settings", error, { message: "Failed to save store settings" });
    return getStoreSettings();
  }
}
