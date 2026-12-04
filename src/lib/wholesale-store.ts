import fs from "fs";
import path from "path";
import { WholesaleEnquiry } from "@/types";
import { getDbPool } from "./db";
import { rethrowIfDatabaseRequired, jsonWritesAllowed } from "./data-mode";

const DATA_FILE = path.join(process.cwd(), "src", "data", "wholesale-enquiries.json");

function readFileList(): WholesaleEnquiry[] {
  try {
    if (!fs.existsSync(DATA_FILE)) return [];
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf-8") || "[]");
  } catch {
    return [];
  }
}

function writeFileList(items: WholesaleEnquiry[]): void {
  if (!jsonWritesAllowed()) return;
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(items, null, 2), "utf-8");
  } catch {}
}

export async function getWholesaleEnquiriesFromDb(): Promise<WholesaleEnquiry[]> {
  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query("SELECT * FROM wholesale_enquiries ORDER BY created_at DESC");
      return res.rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        email: String(r.email),
        phone: r.phone || undefined,
        company: r.company || undefined,
        country: r.country || undefined,
        productsInterested: r.products_interested || undefined,
        quantityRange: r.quantity_range || undefined,
        message: r.message || undefined,
        status: r.status || "New",
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
      }));
    } catch (dbErr) {
      rethrowIfDatabaseRequired(dbErr);}
  }
  return readFileList();
}

export async function addWholesaleEnquiryToDb(
  body: Omit<WholesaleEnquiry, "id" | "status" | "createdAt">
): Promise<WholesaleEnquiry> {
  const item: WholesaleEnquiry = {
    id: `wh-${Date.now()}`,
    name: body.name.trim(),
    email: body.email.trim(),
    phone: body.phone?.trim(),
    company: body.company?.trim(),
    country: body.country?.trim(),
    productsInterested: body.productsInterested?.trim(),
    quantityRange: body.quantityRange?.trim(),
    message: body.message?.trim(),
    status: "New",
    createdAt: new Date().toISOString(),
  };

  const list = readFileList();
  list.unshift(item);
  writeFileList(list);

  const pool = getDbPool();
  if (pool) {
    try {
      await pool.query(
        `INSERT INTO wholesale_enquiries (id, name, email, phone, company, country, products_interested, quantity_range, message, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          item.id,
          item.name,
          item.email,
          item.phone || null,
          item.company || null,
          item.country || null,
          item.productsInterested || null,
          item.quantityRange || null,
          item.message || null,
          item.status,
        ]
      );
    } catch (dbErr) {
      rethrowIfDatabaseRequired(dbErr);}
  }

  return item;
}

export async function updateWholesaleEnquiryStatusInDb(
  id: string,
  status: WholesaleEnquiry["status"]
): Promise<boolean> {
  const list = readFileList();
  const idx = list.findIndex((i) => i.id === id);
  if (idx >= 0) {
    list[idx].status = status;
    writeFileList(list);
  }
  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query("UPDATE wholesale_enquiries SET status = $2 WHERE id = $1", [id, status]);
      return (res.rowCount ?? 0) > 0 || idx >= 0;
    } catch (dbErr) {
      rethrowIfDatabaseRequired(dbErr);}
  }
  return idx >= 0;
}

