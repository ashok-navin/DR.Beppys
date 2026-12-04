import fs from "fs";
import path from "path";
import { getDbPool } from "./db";
import { rethrowIfDatabaseRequired, jsonWritesAllowed } from "./data-mode";
import { log } from "./logger";

export interface ComboItem {
  id: string;
  title: string;
  slug: string;
  badge?: string;
  description: string;
  includedItems: string;
  price: number;
  mrp: number;
  image: string;
  images?: string[];
  inStock: boolean;
  status: "Published" | "Unpublished" | "active" | "draft";
  featured?: boolean;
  stock?: number;
  hsnCode?: string;
  benefits?: string[];
  updatedAt?: string;
}

// No built-in combos: bundles are created by an admin with confirmed prices.
export const DEFAULT_COMBOS: ComboItem[] = [];

const JSON_PATH = path.join(process.cwd(), "src", "data", "combos.json");

function readJsonCombos(): ComboItem[] {
  try {
    if (fs.existsSync(JSON_PATH)) {
      const raw = fs.readFileSync(JSON_PATH, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (err) {
    log.error("combos-store", err, { message: "Error reading combos.json" });
  }
  return DEFAULT_COMBOS;
}

function writeJsonCombos(combos: ComboItem[]) {
  if (!jsonWritesAllowed()) return;
  try {
    const dir = path.dirname(JSON_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(JSON_PATH, JSON.stringify(combos, null, 2), "utf-8");
  } catch (err) {
    log.error("combos-store", err, { message: "Error writing combos.json" });
  }
}

export async function getCombosFromDb(onlyActive = false): Promise<ComboItem[]> {
  const pool = getDbPool();
  if (pool) {
    try {
      let query = "SELECT * FROM product_combos ORDER BY featured DESC, updated_at DESC";
      if (onlyActive) {
        query = "SELECT * FROM product_combos WHERE status IN ('Published', 'active') ORDER BY featured DESC, updated_at DESC";
      }
      const res = await pool.query(query);
      if (res.rows && res.rows.length > 0) {
        return res.rows.map((r: any) => {
          let parsedImages: string[] = [];
          if (Array.isArray(r.images)) {
            parsedImages = r.images;
          } else if (typeof r.images === "string") {
            try {
              const p = JSON.parse(r.images);
              if (Array.isArray(p)) parsedImages = p;
            } catch {}
          }
          if (parsedImages.length === 0 && r.image) {
            parsedImages = [r.image];
          }

          let parsedBenefits: string[] = [];
          if (Array.isArray(r.benefits)) {
            parsedBenefits = r.benefits;
          } else if (typeof r.benefits === "string") {
            try {
              const b = JSON.parse(r.benefits);
              if (Array.isArray(b)) parsedBenefits = b;
            } catch {}
          }
          if (parsedBenefits.length === 0 && r.included_items) {
            parsedBenefits = r.included_items.split("+").map((s: string) => s.trim()).filter(Boolean);
          }

          const stockNum = r.stock !== undefined && r.stock !== null ? Number(r.stock) : 50;
          const statusNorm: "Published" | "Unpublished" =
            r.status === "Unpublished" || r.status === "draft" ? "Unpublished" : "Published";

          return {
            id: r.id,
            title: r.title,
            slug: r.slug,
            badge: r.badge || "",
            description: r.description || "",
            includedItems: r.included_items || "",
            price: Number(r.price) || 0,
            mrp: Number(r.mrp) || 0,
            image: r.image || parsedImages[0] || "/images/drbeepys/product-placeholder.jpg",
            images: parsedImages,
            inStock: stockNum > 0 && r.in_stock !== false,
            stock: stockNum,
            hsnCode: r.hsn_code || "",
            benefits: parsedBenefits,
            status: statusNorm,
            featured: Boolean(r.featured),
            updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
          };
        });
      }

      // If database table is empty, seed with current local combos from JSON or DEFAULT_COMBOS
      const localCombos = readJsonCombos();
      for (const c of localCombos) {
        const seedBenefits = c.benefits && c.benefits.length > 0
          ? c.benefits
          : (c.includedItems ? c.includedItems.split("+").map((s) => s.trim()).filter(Boolean) : []);
        const seedImages = c.images && c.images.length > 0 ? c.images : [c.image || "/images/drbeepys/product-placeholder.jpg"];
        const seedStock = c.stock !== undefined ? c.stock : 50;
        await pool.query(
          `INSERT INTO product_combos (id, title, slug, badge, description, included_items, price, mrp, image, images, in_stock, status, featured, stock, hsn_code, benefits)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
           ON CONFLICT (id) DO UPDATE SET
             title = EXCLUDED.title,
             slug = EXCLUDED.slug,
             badge = EXCLUDED.badge,
             description = EXCLUDED.description,
             included_items = EXCLUDED.included_items,
             price = EXCLUDED.price,
             mrp = EXCLUDED.mrp,
             image = EXCLUDED.image,
             images = EXCLUDED.images,
             stock = EXCLUDED.stock,
             benefits = EXCLUDED.benefits`,
          [
            c.id,
            c.title,
            c.slug,
            c.badge || "",
            c.description || "",
            c.includedItems || "",
            c.price || 0,
            c.mrp || 0,
            c.image || seedImages[0],
            JSON.stringify(seedImages),
            c.inStock !== false,
            c.status === "Unpublished" ? "Unpublished" : "Published",
            c.featured !== false,
            seedStock,
            c.hsnCode || "",
            JSON.stringify(seedBenefits)
          ]
        );
      }
      return localCombos;
    } catch (err) {
      rethrowIfDatabaseRequired(err);
      log.error("combos-store", err, { message: "DB error fetching combos, falling back to JSON" });
    }
  }
  const fileCombos = readJsonCombos();
  return onlyActive ? fileCombos.filter((c) => c.status === "active" || c.status === "Published") : fileCombos;
}

export async function saveComboToDb(combo: ComboItem): Promise<ComboItem> {
  const pool = getDbPool();
  const comboImages = Array.isArray(combo.images) && combo.images.length > 0
    ? combo.images
    : (combo.image ? [combo.image] : ["/images/drbeepys/product-placeholder.jpg"]);
  const primaryImage = comboImages[0] || combo.image || "/images/drbeepys/product-placeholder.jpg";
  combo.image = primaryImage;
  combo.images = comboImages;

  const stockNum = combo.stock !== undefined ? Math.max(0, Number(combo.stock)) : 50;
  const inStockVal = stockNum > 0 && combo.inStock !== false;
  const statusNorm: "Published" | "Unpublished" =
    combo.status === "Unpublished" || combo.status === "draft" ? "Unpublished" : "Published";
  const hsnVal = combo.hsnCode || "";

  const cleanBenefits = Array.isArray(combo.benefits)
    ? combo.benefits.map((b) => b.trim()).filter(Boolean)
    : (combo.includedItems ? combo.includedItems.split("+").map((s) => s.trim()).filter(Boolean) : []);

  combo.stock = stockNum;
  combo.inStock = inStockVal;
  combo.status = statusNorm;
  combo.hsnCode = hsnVal;
  combo.benefits = cleanBenefits;
  combo.featured = statusNorm === "Published"; // If published, always featured/viewable on website

  if (pool) {
    try {
      await pool.query(
        `INSERT INTO product_combos (id, title, slug, badge, description, included_items, price, mrp, image, images, in_stock, status, featured, stock, hsn_code, benefits, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, CURRENT_TIMESTAMP)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           slug = EXCLUDED.slug,
           badge = EXCLUDED.badge,
           description = EXCLUDED.description,
           included_items = EXCLUDED.included_items,
           price = EXCLUDED.price,
           mrp = EXCLUDED.mrp,
           image = EXCLUDED.image,
           images = EXCLUDED.images,
           in_stock = EXCLUDED.in_stock,
           status = EXCLUDED.status,
           featured = EXCLUDED.featured,
           stock = EXCLUDED.stock,
           hsn_code = EXCLUDED.hsn_code,
           benefits = EXCLUDED.benefits,
           updated_at = CURRENT_TIMESTAMP`,
        [
          combo.id,
          combo.title,
          combo.slug,
          combo.badge || "",
          combo.description || "",
          combo.includedItems || "",
          combo.price,
          combo.mrp,
          primaryImage,
          JSON.stringify(comboImages),
          inStockVal,
          statusNorm,
          true,
          stockNum,
          hsnVal,
          JSON.stringify(cleanBenefits),
        ]
      );
    } catch (err) {
      rethrowIfDatabaseRequired(err);
      log.error("combos-store", err, { message: "DB error saving combo" });
    }
  }

  // Always update JSON backup
  const all = readJsonCombos();
  const idx = all.findIndex((c) => c.id === combo.id);
  if (idx >= 0) {
    all[idx] = { ...combo, updatedAt: new Date().toISOString() };
  } else {
    all.unshift({ ...combo, updatedAt: new Date().toISOString() });
  }
  writeJsonCombos(all);
  return combo;
}

export async function deleteComboFromDb(id: string): Promise<boolean> {
  const pool = getDbPool();
  if (pool) {
    try {
      await pool.query("DELETE FROM product_combos WHERE id = $1", [id]);
    } catch (err) {
      rethrowIfDatabaseRequired(err);
      log.error("combos-store", err, { message: "DB error deleting combo" });
    }
  }

  const all = readJsonCombos();
  const filtered = all.filter((c) => c.id !== id);
  writeJsonCombos(filtered);
  return true;
}

export async function decrementComboStockInDb(
  comboIdOrSlugOrTitle: string,
  quantity: number
): Promise<boolean> {
  const qty = Math.max(1, Number(quantity) || 1);
  const target = String(comboIdOrSlugOrTitle || "").trim();
  if (!target) return false;

  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query(
        `UPDATE product_combos
         SET stock = GREATEST(0, stock - $1),
             in_stock = (GREATEST(0, stock - $1) > 0),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2 OR slug = $2 OR LOWER(TRIM(title)) = LOWER(TRIM($2))
         RETURNING id, title, stock, in_stock;`,
        [qty, target]
      );
      if (res.rows.length > 0) {
        log.info("combos-store", { message: `Decremented combo "${res.rows[0].title}" by ${qty}. New stock: ${res.rows[0].stock}` });
      }
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("combos-store", err.message, { message: "decrementComboStockInDb error" });
    }
  }

  // Update in combos.json backup as well
  try {
    const all = readJsonCombos();
    const idx = all.findIndex(
      (c) =>
        c.id === target ||
        c.slug === target ||
        c.title.toLowerCase().trim() === target.toLowerCase().trim()
    );
    if (idx >= 0) {
      const currentStock = all[idx].stock !== undefined ? all[idx].stock : 50;
      const newStock = Math.max(0, currentStock - qty);
      all[idx].stock = newStock;
      all[idx].inStock = newStock > 0;
      all[idx].updatedAt = new Date().toISOString();
      writeJsonCombos(all);
    }
  } catch (err) {
    log.error("combos-store", err, { message: "decrementComboStockInJson error" });
  }

  return true;
}
