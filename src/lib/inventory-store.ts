import type { PoolClient } from "pg";
import { getDbPool } from "./db";
import { getProductsFromDb, getProductByIdFromDb, updateProductInDb } from "./products-store";
import { getCombosFromDb, saveComboToDb } from "./combos-store";

/**
 * Inventory: manual stock adjustments with a reason and an audit trail.
 *
 * Database mode: every adjustment runs in ONE transaction — the item row is locked with
 * SELECT … FOR UPDATE, stock can never go below 0, stock + in_stock are updated together and an
 * inventory_movements row (with stock_after) is written. Order placement / cancellation movements are
 * written by the order service (src/lib/order-service.ts) into the same table.
 *
 * JSON mode (local development without a database): stock is updated through the existing products /
 * combos JSON helpers. There is no movement history in this mode.
 */

export type InventoryItemKind = "product" | "combo";

export const ADJUSTMENT_REASONS = ["manual_adjustment", "correction", "return", "damaged", "initial"] as const;
export type AdjustmentReason = (typeof ADJUSTMENT_REASONS)[number];

export const MOVEMENT_REASON_LABEL: Record<string, string> = {
  order: "Order placed",
  cancel_restock: "Order cancelled (restocked)",
  manual_adjustment: "Manual adjustment",
  correction: "Stock count correction",
  return: "Customer return",
  damaged: "Damaged / written off",
  initial: "Initial stock",
};

export interface AdjustStockInput {
  kind: InventoryItemKind;
  id: string;
  /** Relative change (+ adds, − removes). Use either `change` or `setTo`. */
  change?: number;
  /** Absolute new stock level. */
  setTo?: number;
  reason: AdjustmentReason;
  note?: string;
  actor: string;
}

export interface AdjustStockResult {
  kind: InventoryItemKind;
  id: string;
  stockBefore: number;
  stockAfter: number;
  change: number;
  /** false in JSON mode (no movement history) or when nothing changed */
  movementRecorded: boolean;
}

export class InventoryError extends Error {
  constructor(message: string, public code: "not_found" | "invalid" | "below_zero" | "untracked") {
    super(message);
    this.name = "InventoryError";
  }
}

export interface InventoryMovement {
  id: string;
  kind: InventoryItemKind;
  itemId: string;
  change: number;
  stockAfter: number | null;
  reason: string;
  reasonLabel: string;
  note?: string;
  orderId?: string;
  actor: string;
  createdAt: string;
}

export interface StockOverviewItem {
  kind: InventoryItemKind;
  id: string;
  name: string;
  slug: string;
  sku?: string;
  image?: string;
  category?: string;
  /** null = stock is not tracked for this item (combos without a limit) */
  stock: number | null;
  lowStockThreshold: number;
  inStock: boolean;
  status: string;
  archived: boolean;
  level: "out" | "low" | "ok" | "untracked";
}

const DEFAULT_LOW_STOCK = 5;
const NOTE_MAX = 500;

/** True when stock changes are recorded in inventory_movements (database mode). */
export function movementHistoryAvailable(): boolean {
  return Boolean(getDbPool());
}

function validateInput(input: AdjustStockInput): void {
  if (input.kind !== "product" && input.kind !== "combo") {
    throw new InventoryError("Unknown item type.", "invalid");
  }
  if (!input.id || typeof input.id !== "string") throw new InventoryError("Item id is required.", "invalid");
  if (!(ADJUSTMENT_REASONS as readonly string[]).includes(input.reason)) {
    throw new InventoryError("Choose a reason for this stock change.", "invalid");
  }
  const hasChange = input.change !== undefined && input.change !== null;
  const hasSet = input.setTo !== undefined && input.setTo !== null;
  if (hasChange === hasSet) throw new InventoryError("Give either a change amount or a new stock level.", "invalid");
  if (hasChange && (!Number.isInteger(input.change) || input.change === 0)) {
    throw new InventoryError("The change must be a whole number other than 0.", "invalid");
  }
  if (hasSet && (!Number.isInteger(input.setTo) || (input.setTo as number) < 0)) {
    throw new InventoryError("The new stock level must be a whole number of 0 or more.", "invalid");
  }
}

function computeNext(current: number, input: AdjustStockInput, name: string): number {
  const next = input.setTo !== undefined && input.setTo !== null ? input.setTo : current + (input.change as number);
  if (next < 0) {
    throw new InventoryError(
      `Cannot remove ${Math.abs(input.change || 0)} of ${name}: only ${current} in stock.`,
      "below_zero"
    );
  }
  return next;
}

/** Adjusts stock for one product or combo and records why. */
export async function adjustStock(input: AdjustStockInput): Promise<AdjustStockResult> {
  validateInput(input);
  const note = input.note ? String(input.note).trim().slice(0, NOTE_MAX) : null;
  const actor = (input.actor || "admin").slice(0, 191);
  const pool = getDbPool();

  if (pool) {
    const table = input.kind === "combo" ? "product_combos" : "products";
    const nameCol = input.kind === "combo" ? "title" : "name";
    const client: PoolClient = await pool.connect();
    try {
      await client.query("BEGIN");
      const cur = await client.query(`SELECT id, ${nameCol} AS name, stock FROM ${table} WHERE id = $1 FOR UPDATE`, [
        input.id,
      ]);
      if (!cur.rowCount) throw new InventoryError("Item not found.", "not_found");
      const row = cur.rows[0];
      if (row.stock === null && (input.setTo === undefined || input.setTo === null)) {
        throw new InventoryError(
          `${row.name} has no stock limit yet. Use "Set stock to" to start tracking it.`,
          "untracked"
        );
      }
      const before = row.stock === null ? 0 : Math.max(0, Number(row.stock) || 0);
      const after = computeNext(before, input, row.name);
      const change = after - before;
      if (change === 0 && row.stock !== null) {
        await client.query("ROLLBACK");
        return { kind: input.kind, id: input.id, stockBefore: before, stockAfter: after, change: 0, movementRecorded: false };
      }
      await client.query(
        `UPDATE ${table} SET stock = $1, in_stock = $1 > 0, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
        [after, input.id]
      );
      await client.query(
        `INSERT INTO inventory_movements (item_kind, item_id, change, stock_after, reason, note, actor)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [input.kind, input.id, change, after, input.reason, note, actor]
      );
      await client.query("COMMIT");
      return { kind: input.kind, id: input.id, stockBefore: before, stockAfter: after, change, movementRecorded: true };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  // ── JSON mode: no transactions and no movement history ──
  if (input.kind === "product") {
    const product = await getProductByIdFromDb(input.id);
    if (!product) throw new InventoryError("Item not found.", "not_found");
    const before = Math.max(0, Number(product.stock) || 0);
    const after = computeNext(before, input, product.name);
    if (after !== before) await updateProductInDb(input.id, { stock: after, inStock: after > 0 });
    return { kind: "product", id: input.id, stockBefore: before, stockAfter: after, change: after - before, movementRecorded: false };
  }
  const combo = (await getCombosFromDb()).find((c) => c.id === input.id);
  if (!combo) throw new InventoryError("Item not found.", "not_found");
  const before = Math.max(0, Number(combo.stock) || 0);
  const after = computeNext(before, input, combo.title);
  if (after !== before) await saveComboToDb({ ...combo, stock: after, inStock: after > 0 });
  return { kind: "combo", id: input.id, stockBefore: before, stockAfter: after, change: after - before, movementRecorded: false };
}

/**
 * Records the opening stock of a newly created item (database mode only). Used by the products API
 * so a new product's history starts with where its stock came from.
 */
export async function recordInitialStock(kind: InventoryItemKind, id: string, stock: number, actor: string): Promise<void> {
  const pool = getDbPool();
  if (!pool || !(stock > 0)) return;
  await pool.query(
    `INSERT INTO inventory_movements (item_kind, item_id, change, stock_after, reason, note, actor)
     VALUES ($1, $2, $3, $3, 'initial', 'Opening stock when the item was created', $4)`,
    [kind, id, Math.floor(stock), (actor || "admin").slice(0, 191)]
  );
}

function mapMovement(r: any): InventoryMovement {
  return {
    id: String(r.id),
    kind: r.item_kind === "combo" ? "combo" : "product",
    itemId: String(r.item_id),
    change: Number(r.change) || 0,
    stockAfter: r.stock_after === null || r.stock_after === undefined ? null : Number(r.stock_after),
    reason: String(r.reason),
    reasonLabel: MOVEMENT_REASON_LABEL[r.reason] || String(r.reason),
    note: r.note || undefined,
    orderId: r.order_id || undefined,
    actor: r.actor || "system",
    createdAt: new Date(r.created_at).toISOString(),
  };
}

/** Stock movement history, newest first. Empty in JSON mode (no history kept). */
export async function listMovements(
  opts: { kind?: InventoryItemKind; id?: string; limit?: number } = {}
): Promise<InventoryMovement[]> {
  const pool = getDbPool();
  if (!pool) return [];
  const limit = Math.min(500, Math.max(1, Math.floor(Number(opts.limit) || 100)));
  const where: string[] = [];
  const values: unknown[] = [];
  if (opts.kind) {
    values.push(opts.kind);
    where.push(`item_kind = $${values.length}`);
  }
  if (opts.id) {
    values.push(opts.id);
    where.push(`item_id = $${values.length}`);
  }
  values.push(limit);
  const res = await pool.query(
    `SELECT * FROM inventory_movements ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY created_at DESC, id DESC LIMIT $${values.length}`,
    values
  );
  return res.rows.map(mapMovement);
}

function levelFor(stock: number | null, threshold: number): StockOverviewItem["level"] {
  if (stock === null) return "untracked";
  if (stock <= 0) return "out";
  if (stock <= threshold) return "low";
  return "ok";
}

/** Products and combos with their stock level, low-stock threshold and archive state. */
export async function getStockOverview(): Promise<StockOverviewItem[]> {
  const [products, combos] = await Promise.all([getProductsFromDb(), getCombosFromDb()]);

  // combos-store reports a NULL (untracked) combo stock as 50; read the real value in DB mode
  const rawComboStock = new Map<string, number | null>();
  const pool = getDbPool();
  if (pool && combos.length) {
    const res = await pool.query("SELECT id, stock FROM product_combos");
    for (const r of res.rows) rawComboStock.set(String(r.id), r.stock === null ? null : Number(r.stock));
  }

  const items: StockOverviewItem[] = products.map((p) => {
    const stock = Math.max(0, Number(p.stock) || 0);
    const threshold = p.lowStockThreshold ?? DEFAULT_LOW_STOCK;
    return {
      kind: "product",
      id: p.id,
      name: p.displayName || p.name,
      slug: p.slug,
      sku: p.sku,
      image: p.image,
      category: p.category,
      stock,
      lowStockThreshold: threshold,
      inStock: stock > 0,
      status: p.status || "Published",
      archived: p.status === "Archived",
      level: levelFor(stock, threshold),
    };
  });

  for (const c of combos) {
    const stock = rawComboStock.has(c.id) ? (rawComboStock.get(c.id) as number | null) : Math.max(0, Number(c.stock) || 0);
    items.push({
      kind: "combo",
      id: c.id,
      name: c.title,
      slug: c.slug,
      image: c.image,
      category: "Combo",
      stock,
      lowStockThreshold: DEFAULT_LOW_STOCK,
      inStock: stock === null ? c.inStock : stock > 0,
      status: c.status === "Unpublished" || c.status === "draft" ? "Unpublished" : "Published",
      archived: false,
      level: levelFor(stock, DEFAULT_LOW_STOCK),
    });
  }
  return items;
}
