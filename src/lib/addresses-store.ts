import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { getDbPool } from "./db";
import { jsonWritesAllowed, rethrowIfDatabaseRequired } from "./data-mode";
import { log } from "./logger";

/**
 * Saved delivery addresses of a signed-in customer (table customer_addresses, migration 004).
 * Every function takes the customer id from the server session and only touches that customer's rows.
 * Rules: at most MAX_ADDRESSES per customer and, when a customer has any address, exactly one default.
 * Without a database (local development) the addresses live in src/data/customer-addresses.json.
 */

export const MAX_ADDRESSES = 10;

export interface CustomerAddress {
  id: string;
  label?: string;
  fullName: string;
  phone: string;
  address: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AddressInput {
  label?: unknown;
  fullName?: unknown;
  phone?: unknown;
  address?: unknown;
  isDefault?: unknown;
}

export class AddressError extends Error {
  code: "invalid" | "limit" | "not_found";
  constructor(code: "invalid" | "limit" | "not_found", message: string) {
    super(message);
    this.name = "AddressError";
    this.code = code;
  }
}

interface StoredAddress extends CustomerAddress {
  customerId: string;
}

const FILE = path.join(process.cwd(), "src", "data", "customer-addresses.json");

/* ───────────── Validation ───────────── */

/** Normalises an Indian mobile number to its 10 digits (accepts +91 / 0 prefixes); "" when invalid. */
export function normalizePhone(raw: unknown): string {
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits.length === 10 ? digits : "";
}

export function validateAddressInput(
  input: AddressInput
): { ok: true; value: { label?: string; fullName: string; phone: string; address: string } } | { ok: false; error: string } {
  const fullName = String(input.fullName ?? "").trim();
  const address = String(input.address ?? "").trim();
  const label = String(input.label ?? "").trim();
  const phone = normalizePhone(input.phone);
  if (!fullName) return { ok: false, error: "Please enter the recipient's full name." };
  if (fullName.length > 150) return { ok: false, error: "The name is too long (150 characters at most)." };
  if (!phone) return { ok: false, error: "Please enter a valid 10-digit mobile number." };
  if (address.length < 10) return { ok: false, error: "Please enter the full delivery address (house, street, city, PIN code)." };
  if (address.length > 1000) return { ok: false, error: "The address is too long (1000 characters at most)." };
  if (label.length > 50) return { ok: false, error: "The label is too long (50 characters at most)." };
  return { ok: true, value: { label: label || undefined, fullName, phone, address } };
}

function requireValid(input: AddressInput) {
  const v = validateAddressInput(input);
  if (!v.ok) throw new AddressError("invalid", v.error);
  return v.value;
}

/* ───────────── JSON fallback (local development only) ───────────── */

function readFile(): StoredAddress[] {
  try {
    if (!fs.existsSync(FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(FILE, "utf-8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFile(rows: StoredAddress[]): void {
  if (!jsonWritesAllowed()) {
    throw new Error("Saved addresses need the database when one is configured.");
  }
  fs.writeFileSync(FILE, JSON.stringify(rows, null, 2), "utf-8");
}

function strip(row: StoredAddress): CustomerAddress {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { customerId, ...rest } = row;
  return rest;
}

/** Default first, then most recently updated. */
function sortAddresses<T extends CustomerAddress>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

/** Guarantees exactly one default when the customer has any address (mutates the given rows). */
function fixDefaults(mine: StoredAddress[], preferId?: string): void {
  if (mine.length === 0) return;
  const preferred = preferId ? mine.find((a) => a.id === preferId) : undefined;
  const keep = preferred || mine.find((a) => a.isDefault) || sortAddresses(mine)[0];
  for (const a of mine) a.isDefault = a.id === keep.id;
}

/* ───────────── Database helpers ───────────── */

function mapRow(r: any): CustomerAddress {
  return {
    id: String(r.id),
    label: r.label || undefined,
    fullName: r.full_name,
    phone: r.phone,
    address: r.address,
    isDefault: Boolean(r.is_default),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

const ORDER_SQL = "ORDER BY is_default DESC, updated_at DESC, id ASC";

/** Runs fn in a transaction holding a per-customer lock, so limits and the single default hold under concurrency. */
async function withCustomerLock<T>(customerId: string, fn: (q: (text: string, params?: unknown[]) => Promise<any[]>) => Promise<T>): Promise<T> {
  const pool = getDbPool();
  if (!pool) throw new Error("Database not configured.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`customer_addresses:${customerId}`]);
    const result = await fn(async (text, params) => (await client.query(text, params as any[])).rows);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Makes one row the default (or the newest one when preferId is not given / not found). */
async function normaliseDefaultDb(q: (text: string, params?: unknown[]) => Promise<any[]>, customerId: string, preferId?: string) {
  const rows = await q(`SELECT id, is_default FROM customer_addresses WHERE customer_id = $1 ${ORDER_SQL}`, [customerId]);
  if (rows.length === 0) return;
  const keep =
    (preferId && rows.find((r) => String(r.id) === preferId)) || rows.find((r) => r.is_default) || rows[0];
  await q(
    "UPDATE customer_addresses SET is_default = (id = $2) WHERE customer_id = $1 AND is_default <> (id = $2)",
    [customerId, String(keep.id)]
  );
}

/* ───────────── Public API ───────────── */

export async function listAddresses(customerId: string): Promise<CustomerAddress[]> {
  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query(`SELECT * FROM customer_addresses WHERE customer_id = $1 ${ORDER_SQL}`, [customerId]);
      return res.rows.map(mapRow);
    } catch (err) {
      rethrowIfDatabaseRequired(err);
      log.error("addresses-store", err, { message: "addresses-store listAddresses error" });
    }
  }
  return sortAddresses(readFile().filter((a) => a.customerId === customerId)).map(strip);
}

export async function createAddress(customerId: string, input: AddressInput): Promise<CustomerAddress> {
  const value = requireValid(input);
  const makeDefault = input.isDefault === true;
  const id = `addr-${randomUUID()}`;

  const pool = getDbPool();
  if (pool) {
    try {
      return await withCustomerLock(customerId, async (q) => {
        const count = await q("SELECT COUNT(*)::int AS n FROM customer_addresses WHERE customer_id = $1", [customerId]);
        if (Number(count[0]?.n) >= MAX_ADDRESSES) {
          throw new AddressError("limit", `You can save up to ${MAX_ADDRESSES} addresses. Delete one to add another.`);
        }
        await q(
          `INSERT INTO customer_addresses (id, customer_id, label, full_name, phone, address, is_default)
           VALUES ($1, $2, $3, $4, $5, $6, FALSE)`,
          [id, customerId, value.label || null, value.fullName, value.phone, value.address]
        );
        await normaliseDefaultDb(q, customerId, makeDefault || Number(count[0]?.n) === 0 ? id : undefined);
        const rows = await q("SELECT * FROM customer_addresses WHERE id = $1 AND customer_id = $2", [id, customerId]);
        return mapRow(rows[0]);
      });
    } catch (err) {
      if (err instanceof AddressError) throw err;
      rethrowIfDatabaseRequired(err);
      log.error("addresses-store", err, { message: "addresses-store createAddress error" });
    }
  }

  const all = readFile();
  const mine = all.filter((a) => a.customerId === customerId);
  if (mine.length >= MAX_ADDRESSES) {
    throw new AddressError("limit", `You can save up to ${MAX_ADDRESSES} addresses. Delete one to add another.`);
  }
  const now = new Date().toISOString();
  const row: StoredAddress = { id, customerId, ...value, isDefault: false, createdAt: now, updatedAt: now };
  all.push(row);
  mine.push(row);
  fixDefaults(mine, makeDefault || mine.length === 1 ? id : undefined);
  writeFile(all);
  return strip(row);
}

export async function updateAddress(customerId: string, id: string, input: AddressInput): Promise<CustomerAddress> {
  const value = requireValid(input);
  const makeDefault = input.isDefault === true;

  const pool = getDbPool();
  if (pool) {
    try {
      return await withCustomerLock(customerId, async (q) => {
        const updated = await q(
          `UPDATE customer_addresses SET label = $3, full_name = $4, phone = $5, address = $6, updated_at = NOW()
           WHERE id = $1 AND customer_id = $2 RETURNING id`,
          [id, customerId, value.label || null, value.fullName, value.phone, value.address]
        );
        if (updated.length === 0) throw new AddressError("not_found", "That address was not found.");
        await normaliseDefaultDb(q, customerId, makeDefault ? id : undefined);
        const rows = await q("SELECT * FROM customer_addresses WHERE id = $1 AND customer_id = $2", [id, customerId]);
        return mapRow(rows[0]);
      });
    } catch (err) {
      if (err instanceof AddressError) throw err;
      rethrowIfDatabaseRequired(err);
      log.error("addresses-store", err, { message: "addresses-store updateAddress error" });
    }
  }

  const all = readFile();
  const row = all.find((a) => a.id === id && a.customerId === customerId);
  if (!row) throw new AddressError("not_found", "That address was not found.");
  row.label = value.label;
  row.fullName = value.fullName;
  row.phone = value.phone;
  row.address = value.address;
  row.updatedAt = new Date().toISOString();
  fixDefaults(all.filter((a) => a.customerId === customerId), makeDefault ? id : undefined);
  writeFile(all);
  return strip(row);
}

export async function setDefaultAddress(customerId: string, id: string): Promise<CustomerAddress> {
  const pool = getDbPool();
  if (pool) {
    try {
      return await withCustomerLock(customerId, async (q) => {
        const rows = await q("SELECT id FROM customer_addresses WHERE id = $1 AND customer_id = $2", [id, customerId]);
        if (rows.length === 0) throw new AddressError("not_found", "That address was not found.");
        await normaliseDefaultDb(q, customerId, id);
        const after = await q("SELECT * FROM customer_addresses WHERE id = $1 AND customer_id = $2", [id, customerId]);
        return mapRow(after[0]);
      });
    } catch (err) {
      if (err instanceof AddressError) throw err;
      rethrowIfDatabaseRequired(err);
      log.error("addresses-store", err, { message: "addresses-store setDefaultAddress error" });
    }
  }

  const all = readFile();
  const row = all.find((a) => a.id === id && a.customerId === customerId);
  if (!row) throw new AddressError("not_found", "That address was not found.");
  fixDefaults(all.filter((a) => a.customerId === customerId), id);
  writeFile(all);
  return strip(row);
}

export async function deleteAddress(customerId: string, id: string): Promise<void> {
  const pool = getDbPool();
  if (pool) {
    try {
      await withCustomerLock(customerId, async (q) => {
        const removed = await q("DELETE FROM customer_addresses WHERE id = $1 AND customer_id = $2 RETURNING id", [id, customerId]);
        if (removed.length === 0) throw new AddressError("not_found", "That address was not found.");
        // If the default was removed, the most recently updated remaining address becomes the default
        await normaliseDefaultDb(q, customerId);
      });
      return;
    } catch (err) {
      if (err instanceof AddressError) throw err;
      rethrowIfDatabaseRequired(err);
      log.error("addresses-store", err, { message: "addresses-store deleteAddress error" });
    }
  }

  const all = readFile();
  const idx = all.findIndex((a) => a.id === id && a.customerId === customerId);
  if (idx === -1) throw new AddressError("not_found", "That address was not found.");
  all.splice(idx, 1);
  fixDefaults(all.filter((a) => a.customerId === customerId));
  writeFile(all);
}
