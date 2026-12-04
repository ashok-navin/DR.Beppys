import fs from "fs";
import path from "path";
import { CustomerDetails } from "@/types";
import { PricedLine } from "./pricing";
import { getDbPool } from "./db";
import { jsonWritesAllowed } from "./data-mode";
import { log } from "./logger";

/**
 * A checkout is saved here (server-priced) when the Razorpay order is created.
 * The order is only turned into a real order after Razorpay confirms the payment,
 * either from the browser (/api/orders) or from the webhook, whichever arrives first.
 *
 * Stored in PostgreSQL (table pending_checkouts) when a database is configured, so a paid
 * checkout survives restarts, redeploys and multiple server instances. Without a database
 * (local development) it falls back to src/data/pending-checkouts.json.
 */
const FILE = path.join(process.cwd(), "src", "data", "pending-checkouts.json");
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

export interface PendingCheckout {
  razorpayOrderId: string;
  customer: CustomerDetails;
  items: PricedLine[];
  subtotal: number;
  deliveryCharge: number;
  discount: number;
  couponCode?: string;
  total: number;
  paymentMethod: string;
  /** Signed-in customer at checkout time (links the order to their account) */
  customerId?: string;
  createdAt: number;
  /** Set once the real order exists. */
  orderId?: string;
}

/* ---------- JSON (local development only) ---------- */
function load(): Record<string, PendingCheckout> {
  try {
    if (!fs.existsSync(FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(FILE, "utf-8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function save(map: Record<string, PendingCheckout>): void {
  if (!jsonWritesAllowed()) return;
  try {
    const cutoff = Date.now() - KEEP_MS;
    for (const k of Object.keys(map)) {
      if (map[k].createdAt < cutoff) delete map[k];
    }
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(map, null, 2), "utf-8");
  } catch (err: any) {
    log.error("pending-checkouts", err.message, { message: "pending-checkouts save error" });
  }
}

export async function savePendingCheckout(entry: PendingCheckout): Promise<void> {
  const pool = getDbPool();
  if (pool) {
    await pool.query(
      `INSERT INTO pending_checkouts (razorpay_order_id, payload, created_at)
       VALUES ($1, $2::jsonb, $3)
       ON CONFLICT (razorpay_order_id) DO UPDATE SET payload = EXCLUDED.payload`,
      [entry.razorpayOrderId, JSON.stringify(entry), new Date(entry.createdAt)]
    );
    // Housekeeping: unpaid checkouts older than 7 days are no longer needed
    await pool.query(
      "DELETE FROM pending_checkouts WHERE order_id IS NULL AND created_at < NOW() - INTERVAL '7 days'"
    );
    return;
  }
  const map = load();
  map[entry.razorpayOrderId] = entry;
  save(map);
}

export async function getPendingCheckout(razorpayOrderId: string): Promise<PendingCheckout | null> {
  const pool = getDbPool();
  if (pool) {
    const res = await pool.query(
      "SELECT payload, order_id FROM pending_checkouts WHERE razorpay_order_id = $1",
      [razorpayOrderId]
    );
    if (res.rows.length === 0) return null;
    const payload = res.rows[0].payload as PendingCheckout;
    return { ...payload, orderId: res.rows[0].order_id || payload.orderId || undefined };
  }
  return load()[razorpayOrderId] || null;
}

export async function markPendingFulfilled(razorpayOrderId: string, orderId: string): Promise<void> {
  const pool = getDbPool();
  if (pool) {
    await pool.query("UPDATE pending_checkouts SET order_id = $2 WHERE razorpay_order_id = $1", [
      razorpayOrderId,
      orderId,
    ]);
    return;
  }
  const map = load();
  if (map[razorpayOrderId]) {
    map[razorpayOrderId].orderId = orderId;
    save(map);
  }
}
