import fs from "fs";
import path from "path";
import { Product } from "@/types";
import { getDbPool } from "./db";
import { rethrowIfDatabaseRequired, jsonWritesAllowed } from "./data-mode";
import { log } from "./logger";

const DATA_FILE = path.join(process.cwd(), "src", "data", "custom-products.json");

let hasImagesColumnCache: boolean | null = null;

async function checkHasImagesColumn(pool: any): Promise<boolean> {
  if (hasImagesColumnCache !== null) return hasImagesColumnCache;
  if (!pool) return false;
  try {

    // Check whether the column exists in information_schema
    const res = await pool.query(`
      SELECT 1 FROM information_schema.columns 
      WHERE table_name = 'products' AND column_name = 'images'
      LIMIT 1;
    `);
    hasImagesColumnCache = res.rows.length > 0;
    return hasImagesColumnCache;
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.warn("products-store", { message: "Could not check if images column exists", error: err.message instanceof Error ? err.message.message : String(err.message) });
    return false;
  }
}

function safeJsonParam(val: any): string | null {
  if (val === undefined || val === null) return null;
  if (typeof val === "string") {
    if (!val.trim()) return null;
    try {
      JSON.parse(val);
      return val;
    } catch {
      return JSON.stringify(val);
    }
  }
  return JSON.stringify(val);
}

export function syncProductToPostgres(p: Product): void {
  try {
    const pool = getDbPool();
    if (!pool) return;

    checkHasImagesColumn(pool).then((hasImages) => {
      const imagesArr = Array.isArray(p.images) && p.images.length > 0
        ? p.images
        : (p.image ? [p.image] : ["/images/drbeepys/product-placeholder.jpg"]);

      let query = "";
      let values: any[] = [];

      if (hasImages) {
        query = `
          INSERT INTO products (
            id, slug, name, weight, price, original_price, mrp, image,
            category_name, category_slug, rating, review_count, description,
            in_stock, stock, organic_cert, badge, hsn_code, is_featured,
            benefits, nutrition, variants, status, images, meta_title, meta_description,
            sales_count_mode, manual_sales_count
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
            $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26,
            $27, $28
          )
          ON CONFLICT (id) DO UPDATE SET
            slug = EXCLUDED.slug,
            name = EXCLUDED.name,
            weight = EXCLUDED.weight,
            price = EXCLUDED.price,
            original_price = EXCLUDED.original_price,
            mrp = EXCLUDED.mrp,
            image = EXCLUDED.image,
            category_name = EXCLUDED.category_name,
            category_slug = EXCLUDED.category_slug,
            rating = EXCLUDED.rating,
            review_count = EXCLUDED.review_count,
            description = EXCLUDED.description,
            in_stock = EXCLUDED.in_stock,
            stock = EXCLUDED.stock,
            organic_cert = EXCLUDED.organic_cert,
            badge = EXCLUDED.badge,
            hsn_code = EXCLUDED.hsn_code,
            is_featured = EXCLUDED.is_featured,
            benefits = EXCLUDED.benefits,
            nutrition = EXCLUDED.nutrition,
            variants = EXCLUDED.variants,
            status = EXCLUDED.status,
            images = EXCLUDED.images,
            meta_title = EXCLUDED.meta_title,
            meta_description = EXCLUDED.meta_description,
            sales_count_mode = EXCLUDED.sales_count_mode,
            manual_sales_count = EXCLUDED.manual_sales_count,
            updated_at = CURRENT_TIMESTAMP;
        `;
        values = [
          p.id,
          p.slug,
          p.name,
          p.weight || null,
          p.price || 0,
          p.originalPrice || p.price || 0,
          p.mrp || p.originalPrice || p.price || 0,
          p.image || imagesArr[0] || null,
          p.category || null,
          p.categorySlug || null,
          Number(p.rating) || 0,
          p.reviewCount || 0,
          p.description || null,
          p.inStock !== false,
          p.stock !== undefined ? p.stock : 50,
          p.organicCert || null,
          p.badge || null,
          p.hsnCode || null,
          Boolean(p.isFeatured),
          p.benefits ? JSON.stringify(p.benefits) : null,
          p.nutrition ? JSON.stringify(p.nutrition) : null,
          p.variants ? JSON.stringify(p.variants) : null,
          p.status || "Published",
          JSON.stringify(imagesArr),
          p.metaTitle || p.name || null,
          p.metaDescription || p.description || null,
          p.salesCountMode || "website",
          p.manualSalesCount !== undefined ? Math.max(0, Number(p.manualSalesCount)) : 0,
        ];
      } else {
        query = `
          INSERT INTO products (
            id, slug, name, weight, price, original_price, mrp, image,
            category_name, category_slug, rating, review_count, description,
            in_stock, stock, organic_cert, badge, hsn_code, is_featured,
            benefits, nutrition, variants, status, meta_title, meta_description,
            sales_count_mode, manual_sales_count
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
            $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25,
            $26, $27
          )
          ON CONFLICT (id) DO UPDATE SET
            slug = EXCLUDED.slug,
            name = EXCLUDED.name,
            weight = EXCLUDED.weight,
            price = EXCLUDED.price,
            original_price = EXCLUDED.original_price,
            mrp = EXCLUDED.mrp,
            image = EXCLUDED.image,
            category_name = EXCLUDED.category_name,
            category_slug = EXCLUDED.category_slug,
            rating = EXCLUDED.rating,
            review_count = EXCLUDED.review_count,
            description = EXCLUDED.description,
            in_stock = EXCLUDED.in_stock,
            stock = EXCLUDED.stock,
            organic_cert = EXCLUDED.organic_cert,
            badge = EXCLUDED.badge,
            hsn_code = EXCLUDED.hsn_code,
            is_featured = EXCLUDED.is_featured,
            benefits = EXCLUDED.benefits,
            nutrition = EXCLUDED.nutrition,
            variants = EXCLUDED.variants,
            status = EXCLUDED.status,
            meta_title = EXCLUDED.meta_title,
            meta_description = EXCLUDED.meta_description,
            sales_count_mode = EXCLUDED.sales_count_mode,
            manual_sales_count = EXCLUDED.manual_sales_count,
            updated_at = CURRENT_TIMESTAMP;
        `;
        values = [
          p.id,
          p.slug,
          p.name,
          p.weight || null,
          p.price || 0,
          p.originalPrice || p.price || 0,
          p.mrp || p.originalPrice || p.price || 0,
          p.image || imagesArr[0] || null,
          p.category || null,
          p.categorySlug || null,
          Number(p.rating) || 0,
          p.reviewCount || 0,
          p.description || null,
          p.inStock !== false,
          p.stock !== undefined ? p.stock : 50,
          p.organicCert || null,
          p.badge || null,
          p.hsnCode || null,
          Boolean(p.isFeatured),
          p.benefits ? JSON.stringify(p.benefits) : null,
          p.nutrition ? JSON.stringify(p.nutrition) : null,
          p.variants ? JSON.stringify(p.variants) : null,
          p.status || "Published",
          p.metaTitle || p.name || null,
          p.metaDescription || p.description || null,
          p.salesCountMode || "website",
          p.manualSalesCount !== undefined ? Math.max(0, Number(p.manualSalesCount)) : 0,
        ];
      }

      pool.query(query, values).catch((err) => {
        log.error("products-store", err.message, { message: "Failed to sync product to PostgreSQL" });
      });
    }).catch(() => {});
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("products-store", err.message, { message: "Error in syncProductToPostgres" });
  }
}

export function mapDbRowToProduct(row: any): Product {
  let images: string[] = [];
  if (Array.isArray(row.images)) {
    images = row.images;
  } else if (typeof row.images === "string") {
    try {
      const parsed = JSON.parse(row.images);
      if (Array.isArray(parsed)) {
        images = parsed;
      } else if (typeof parsed === "string") {
        images = [parsed];
      }
    } catch {
      if (row.images.startsWith("/") || row.images.startsWith("http")) {
        images = [row.images];
      }
    }
  }

  if (images.length === 0 && row.image) {
    images = [row.image];
  }
  if (images.length === 0) {
    images = ["/images/drbeepys/prod-dual-tooth-comb.jpg"];
  }

  const primaryImage = images[0] || row.image || "/images/drbeepys/prod-dual-tooth-comb.jpg";

  let collectionTags: string[] = [];
  if (Array.isArray(row.collection_tags)) {
    collectionTags = row.collection_tags;
  } else if (typeof row.collection_tags === "string") {
    try {
      const parsed = JSON.parse(row.collection_tags);
      if (Array.isArray(parsed)) collectionTags = parsed;
    } catch {}
  }

  // An archived product (archived_at set, or legacy status "Archived") always reports status "Archived"
  const archived = Boolean(row.archived_at) || row.status === "Archived";

  const parsedMrp = row.mrp !== null && row.mrp !== undefined && Number(row.mrp) > 0 ? Number(row.mrp) : undefined;
  const parsedOrig = row.original_price !== null && row.original_price !== undefined && Number(row.original_price) > 0 ? Number(row.original_price) : undefined;

  return {
    id: String(row.id),
    slug: String(row.slug || ""),
    name: String(row.name || "Untitled Product"),
    displayName: row.display_name || undefined,
    sku: row.sku || undefined,
    weight: row.weight || "Standard",
    price: Number(row.price) || 0,
    originalPrice: parsedOrig,
    mrp: parsedMrp,
    offerLabel: row.offer_label || undefined,
    offerBadge: row.offer_badge || undefined,
    image: primaryImage,
    images,
    category: row.category_name || "Daily Essentials",
    categorySlug: row.category_slug || "daily-essentials",
    collectionTags,
    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : 0,
    reviewCount: Number(row.review_count) || 0,
    description: row.description || "",
    inStock: row.stock !== undefined && row.stock !== null ? Number(row.stock) > 0 : Boolean(row.in_stock),
    stock: Math.max(0, Number(row.stock) || 0),
    lowStockThreshold: row.low_stock_threshold !== undefined && row.low_stock_threshold !== null ? Number(row.low_stock_threshold) : 5,
    organicCert: row.organic_cert || undefined,
    badge: row.badge || undefined,
    hsnCode: row.hsn_code || undefined,
    isFeatured: Boolean(row.is_featured),
    benefits: Array.isArray(row.benefits)
      ? row.benefits
      : typeof row.benefits === "string"
      ? (() => { try { return JSON.parse(row.benefits); } catch { return []; } })()
      : [],
    nutrition: row.nutrition || undefined,
    variants: Array.isArray(row.variants)
      ? row.variants
      : typeof row.variants === "string"
      ? (() => { try { return JSON.parse(row.variants); } catch { return []; } })()
      : [],
    status: archived ? "Archived" : row.status || "Published",
    salesCountMode: (row.sales_count_mode === "manual" ? "manual" : "website") as "website" | "manual",
    manualSalesCount: Number(row.manual_sales_count) || 0,
    metaTitle: row.meta_title || row.name || undefined,
    metaDescription: row.meta_description || row.description || undefined,
    wholesaleEligible: Boolean(row.wholesale_eligible),
    wholesalePrice: row.wholesale_price !== null && row.wholesale_price !== undefined ? Number(row.wholesale_price) : undefined,
    minOrderQty: row.min_order_qty !== undefined && row.min_order_qty !== null ? Number(row.min_order_qty) : 1,
    usageDurationDays: row.usage_duration_days !== null && row.usage_duration_days !== undefined ? Number(row.usage_duration_days) : undefined,
    resaleReminderDaysBefore: row.resale_reminder_days_before !== null && row.resale_reminder_days_before !== undefined ? Number(row.resale_reminder_days_before) : undefined,
  };
}

/** Archived products are retired from the catalogue but kept for order history. */
export function isProductArchived(p: Pick<Product, "status">): boolean {
  return p.status === "Archived";
}

/**
 * Whether a product may appear anywhere on the storefront (shop, search, sitemap, pricing).
 * Unpublished drafts and archived products never do.
 */
export function isProductPubliclyVisible(p: Pick<Product, "status">): boolean {
  return p.status !== "Unpublished" && p.status !== "Archived" && p.status !== "Draft";
}

export async function getProductsFromDb(status?: string): Promise<Product[]> {
  const pool = getDbPool();
  if (pool) {
    try {
      await checkHasImagesColumn(pool);
      // Auto-heal any products where stock was refilled (> 0) but in_stock was stuck as false
      await pool.query("UPDATE products SET in_stock = true WHERE stock > 0 AND in_stock = false;").catch(() => {});
      await pool.query("UPDATE products SET in_stock = false WHERE stock = 0 AND in_stock = true;").catch(() => {});

      const res = await pool.query(
        "SELECT * FROM products ORDER BY is_featured DESC, created_at DESC, id ASC"
      );
      const prods = res.rows.map(mapDbRowToProduct);
      if (status === "published") {
        return prods.filter(isProductPubliclyVisible);
      }
      if (status === "archived") return prods.filter(isProductArchived);
      return prods;
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("products-store", err.message, { message: "Error fetching products from DB" });
    }
  }
  if (status === "archived") return getAllProducts().filter(isProductArchived);
  return status === "published" ? getPublishedProducts() : getAllProducts();
}

export async function getProductByIdFromDb(id: string): Promise<Product | null> {
  const pool = getDbPool();
  if (pool) {
    try {
      await checkHasImagesColumn(pool);
      // Auto-heal any products where stock was refilled (> 0) but in_stock was stuck as false
      await pool.query("UPDATE products SET in_stock = true WHERE stock > 0 AND in_stock = false;").catch(() => {});
      await pool.query("UPDATE products SET in_stock = false WHERE stock = 0 AND in_stock = true;").catch(() => {});

      const res = await pool.query("SELECT * FROM products WHERE id = $1", [id]);
      if (res.rows.length > 0) return mapDbRowToProduct(res.rows[0]);
      return null;
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("products-store", err.message, { message: "Error fetching product by id from DB" });
    }
  }
  return getProductById(id) || null;
}

/**
 * Storefront product lookup by slug (or id). Archived products are treated as not found unless
 * `includeArchived` is set, so retired products 404 on the product page.
 */
export async function getProductBySlugFromDb(
  slug: string,
  opts: { includeArchived?: boolean } = {}
): Promise<Product | null> {
  const found = await findProductBySlug(slug);
  if (found && !opts.includeArchived && isProductArchived(found)) return null;
  return found;
}

async function findProductBySlug(slug: string): Promise<Product | null> {
  const clean = decodeURIComponent(slug).toLowerCase().trim();
  const pool = getDbPool();
  if (pool) {
    try {
      await checkHasImagesColumn(pool);
      // Auto-heal any products where stock was refilled (> 0) but in_stock was stuck as false
      await pool.query("UPDATE products SET in_stock = true WHERE stock > 0 AND in_stock = false;").catch(() => {});
      await pool.query("UPDATE products SET in_stock = false WHERE stock = 0 AND in_stock = true;").catch(() => {});

      const res = await pool.query(
        "SELECT * FROM products WHERE LOWER(TRIM(slug)) = $1 OR LOWER(TRIM(id)) = $1 LIMIT 1",
        [clean]
      );
      if (res.rows.length > 0) return mapDbRowToProduct(res.rows[0]);
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("products-store", err.message, { message: "Error fetching product by slug from DB" });
    }
  }
  return getProductBySlug(slug) || null;
}

export async function addProductToDb(body: any): Promise<Product> {
  const pool = getDbPool();
  const id = body.id || `prod-${Date.now()}`;
  const slug =
    body.slug ||
    (body.name || "new-product")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

  const categoryName = body.category || "Uncategorized";
  const categorySlug = body.categorySlug || getCategorySlugByName(categoryName);
  const mainVariant = body.variants && body.variants.length > 0 ? body.variants[0] : null;
  const finalWeight = body.weight || mainVariant?.size || "Standard";
  const finalPrice = Number(body.price) || Number(mainVariant?.price) || 0;
  const finalMrp = Number(body.mrp) || Number(mainVariant?.mrp) || Number(body.originalPrice) || finalPrice;
  const fallbackImage = body.image || body.images?.[0] || "/images/drbeepys/product-placeholder.jpg";

  const stockQty = body.stock !== undefined ? Math.max(0, Number(body.stock)) : 50;
  const inStockVal = stockQty > 0 && body.inStock !== false;

  const imagesArr = Array.isArray(body.images) && body.images.length > 0
    ? body.images
    : (body.image ? [body.image] : [fallbackImage]);

  if (pool) {
    try {
      const hasImages = await checkHasImagesColumn(pool);
      let query = "";
      let values: any[] = [];

      if (hasImages) {
        query = `
          INSERT INTO products (
            id, slug, name, weight, price, original_price, mrp, image,
            category_name, category_slug, rating, review_count, description,
            in_stock, stock, organic_cert, badge, hsn_code, is_featured,
            benefits, nutrition, variants, status, images, meta_title, meta_description
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
            $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26
          ) RETURNING *;
        `;
        values = [
          id,
          slug,
          body.name.trim(),
          finalWeight,
          finalPrice,
          finalMrp,
          finalMrp,
          imagesArr[0] || fallbackImage,
          categoryName,
          categorySlug,
          Number(body.rating) || 0, // ratings come only from real reviews
          body.reviewCount || 0,
          body.description || "",
          inStockVal,
          stockQty,
          body.organicCert || null,
          body.badge || null,
          body.hsnCode || null,
          Boolean(body.isFeatured),
          body.benefits ? JSON.stringify(body.benefits) : JSON.stringify([]),
          body.nutrition ? JSON.stringify(body.nutrition) : null,
          body.variants ? JSON.stringify(body.variants) : JSON.stringify([]),
          body.status || "Published",
          JSON.stringify(imagesArr),
          body.metaTitle || body.name.trim(),
          body.metaDescription || body.description || "",
        ];
      } else {
        query = `
          INSERT INTO products (
            id, slug, name, weight, price, original_price, mrp, image,
            category_name, category_slug, rating, review_count, description,
            in_stock, stock, organic_cert, badge, hsn_code, is_featured,
            benefits, nutrition, variants, status, meta_title, meta_description
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
            $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25
          ) RETURNING *;
        `;
        values = [
          id,
          slug,
          body.name.trim(),
          finalWeight,
          finalPrice,
          finalMrp,
          finalMrp,
          imagesArr[0] || fallbackImage,
          categoryName,
          categorySlug,
          Number(body.rating) || 0, // ratings come only from real reviews
          body.reviewCount || 0,
          body.description || "",
          inStockVal,
          stockQty,
          body.organicCert || null,
          body.badge || null,
          body.hsnCode || null,
          Boolean(body.isFeatured),
          body.benefits ? JSON.stringify(body.benefits) : JSON.stringify([]),
          body.nutrition ? JSON.stringify(body.nutrition) : null,
          body.variants ? JSON.stringify(body.variants) : JSON.stringify([]),
          body.status || "Published",
          body.metaTitle || body.name.trim(),
          body.metaDescription || body.description || "",
        ];
      }

      const res = await pool.query(query, values);
      return mapDbRowToProduct(res.rows[0]);
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("products-store", err.message, { message: "Error inserting product into DB" });
      throw err;
    }
  }
  return addProduct(body);
}

export async function updateProductInDb(id: string, updates: Partial<Product>): Promise<Product | null> {
  const pool = getDbPool();
  if (pool) {
    try {
      const existingRes = await pool.query("SELECT * FROM products WHERE id = $1", [id]);
      if (existingRes.rows.length === 0) return null;
      const existing = existingRes.rows[0];

      const categoryName = updates.category !== undefined ? updates.category : existing.category_name;
      const categorySlug = updates.categorySlug || (updates.category ? getCategorySlugByName(updates.category) : existing.category_slug);
      const mainVariant = updates.variants && updates.variants.length > 0 ? updates.variants[0] : null;
      const finalWeight = updates.weight !== undefined ? updates.weight : (mainVariant?.size || existing.weight);
      const finalPrice = updates.price !== undefined ? Number(updates.price) : (mainVariant?.price !== undefined ? Number(mainVariant.price) : Number(existing.price));
      const finalMrp = updates.mrp !== undefined
        ? Number(updates.mrp)
        : (updates.originalPrice !== undefined
            ? Number(updates.originalPrice)
            : (mainVariant?.mrp !== undefined
                ? Number(mainVariant.mrp)
                : (existing.mrp !== null && existing.mrp !== undefined ? Number(existing.mrp) : (existing.original_price ? Number(existing.original_price) : finalPrice))));
      const finalStock = updates.stock !== undefined ? Math.max(0, Number(updates.stock)) : Math.max(0, Number(existing.stock) || 0);
      const finalInStock = updates.inStock !== undefined
        ? (Boolean(updates.inStock) && finalStock > 0)
        : finalStock > 0;

      let existingImages: string[] = [];
      if (Array.isArray(existing.images)) {
        existingImages = existing.images;
      } else if (typeof existing.images === "string") {
        try {
          const parsed = JSON.parse(existing.images);
          if (Array.isArray(parsed)) existingImages = parsed;
        } catch {}
      }
      if (existingImages.length === 0 && existing.image) {
        existingImages = [existing.image];
      }

      const finalImages = updates.images !== undefined
        ? updates.images
        : existingImages;

      const finalImage = (finalImages && finalImages.length > 0)
        ? finalImages[0]
        : (updates.image || existing.image || "/images/drbeepys/product-placeholder.jpg");

      const finalFeatured = updates.isFeatured !== undefined ? Boolean(updates.isFeatured) : Boolean(existing.is_featured);

      // Archive state only changes through setProductArchived(); a normal edit keeps it
      const existingArchived = Boolean(existing.archived_at) || existing.status === "Archived";
      const statusParam =
        existingArchived || !updates.status || updates.status === "Archived" ? null : updates.status;

      const hasImages = await checkHasImagesColumn(pool);
      let query = "";
      let values: any[] = [];

      if (hasImages) {
        query = `
          UPDATE products SET
            name = COALESCE($2, name),
            slug = COALESCE($3, slug),
            weight = $4,
            price = $5,
            original_price = $6,
            mrp = $7,
            image = $8,
            category_name = $9,
            category_slug = $10,
            in_stock = $11,
            stock = $12,
            status = COALESCE($13, status),
            hsn_code = $14,
            is_featured = $15,
            benefits = COALESCE($16, benefits),
            variants = COALESCE($17, variants),
            description = COALESCE($18, description),
            images = COALESCE($19, images),
            meta_title = COALESCE($20, meta_title),
            meta_description = COALESCE($21, meta_description),
            sales_count_mode = COALESCE($22, sales_count_mode),
            manual_sales_count = COALESCE($23, manual_sales_count),
            display_name = COALESCE($24, display_name),
            offer_label = COALESCE($25, offer_label),
            offer_badge = COALESCE($26, offer_badge),
            collection_tags = COALESCE($27, collection_tags),
            sku = COALESCE($28, sku),
            low_stock_threshold = COALESCE($29, low_stock_threshold),
            wholesale_eligible = COALESCE($30, wholesale_eligible),
            wholesale_price = COALESCE($31, wholesale_price),
            min_order_qty = COALESCE($32, min_order_qty),
            usage_duration_days = COALESCE($33, usage_duration_days),
            resale_reminder_days_before = COALESCE($34, resale_reminder_days_before),
            updated_at = CURRENT_TIMESTAMP
          WHERE id = $1
          RETURNING *;
        `;
        values = [
          id,
          updates.name !== undefined ? updates.name.trim() : null,
          updates.slug !== undefined ? updates.slug.trim() : null,
          finalWeight,
          finalPrice,
          updates.originalPrice !== undefined ? updates.originalPrice : existing.original_price,
          updates.mrp !== undefined ? updates.mrp : existing.mrp,
          finalImage,
          categoryName,
          categorySlug,
          finalInStock,
          finalStock,
          statusParam,
          updates.hsnCode !== undefined ? String(updates.hsnCode).trim() : existing.hsn_code,
          finalFeatured,
          updates.benefits !== undefined ? safeJsonParam(updates.benefits) : null,
          updates.variants !== undefined ? safeJsonParam(updates.variants) : null,
          updates.description !== undefined ? updates.description : null,
          updates.images !== undefined ? safeJsonParam(updates.images) : null,
          updates.metaTitle !== undefined ? updates.metaTitle : null,
          updates.metaDescription !== undefined ? updates.metaDescription : null,
          updates.salesCountMode !== undefined ? updates.salesCountMode : null,
          updates.manualSalesCount !== undefined ? Math.max(0, Number(updates.manualSalesCount)) : null,
          updates.displayName !== undefined ? updates.displayName : null,
          updates.offerLabel !== undefined ? updates.offerLabel : null,
          updates.offerBadge !== undefined ? updates.offerBadge : null,
          updates.collectionTags !== undefined ? safeJsonParam(updates.collectionTags) : null,
          updates.sku !== undefined ? updates.sku : null,
          updates.lowStockThreshold !== undefined ? Number(updates.lowStockThreshold) : null,
          updates.wholesaleEligible !== undefined ? Boolean(updates.wholesaleEligible) : null,
          updates.wholesalePrice !== undefined ? Number(updates.wholesalePrice) : null,
          updates.minOrderQty !== undefined ? Number(updates.minOrderQty) : null,
          updates.usageDurationDays !== undefined ? Number(updates.usageDurationDays) : null,
          updates.resaleReminderDaysBefore !== undefined ? Number(updates.resaleReminderDaysBefore) : null,
        ];
      } else {
        query = `
          UPDATE products SET
            name = COALESCE($2, name),
            slug = COALESCE($3, slug),
            weight = $4,
            price = $5,
            original_price = $6,
            mrp = $7,
            image = $8,
            category_name = $9,
            category_slug = $10,
            in_stock = $11,
            stock = $12,
            status = COALESCE($13, status),
            hsn_code = $14,
            is_featured = $15,
            benefits = COALESCE($16, benefits),
            variants = COALESCE($17, variants),
            description = COALESCE($18, description),
            meta_title = COALESCE($19, meta_title),
            meta_description = COALESCE($20, meta_description),
            sales_count_mode = COALESCE($21, sales_count_mode),
            manual_sales_count = COALESCE($22, manual_sales_count),
            updated_at = CURRENT_TIMESTAMP
          WHERE id = $1
          RETURNING *;
        `;
        values = [
          id,
          updates.name !== undefined ? updates.name.trim() : null,
          updates.slug !== undefined ? updates.slug.trim() : null,
          finalWeight,
          finalPrice,
          finalMrp,
          finalMrp,
          finalImage,
          categoryName,
          categorySlug,
          finalInStock,
          finalStock,
          statusParam,
          updates.hsnCode !== undefined ? String(updates.hsnCode).trim() : existing.hsn_code,
          finalFeatured,
          updates.benefits !== undefined ? safeJsonParam(updates.benefits) : null,
          updates.variants !== undefined ? safeJsonParam(updates.variants) : null,
          updates.description !== undefined ? updates.description : null,
          updates.metaTitle !== undefined ? updates.metaTitle : null,
          updates.metaDescription !== undefined ? updates.metaDescription : null,
          updates.salesCountMode !== undefined ? updates.salesCountMode : null,
          updates.manualSalesCount !== undefined ? Math.max(0, Number(updates.manualSalesCount)) : null,
        ];
      }

      const res = await pool.query(query, values);
      return mapDbRowToProduct(res.rows[0]);
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("products-store", err.message, { message: "Error updating product in DB" });
      throw err;
    }
  }
  return updateProduct(id, updates);
}

export async function deleteProductFromDb(id: string): Promise<boolean> {
  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query("DELETE FROM products WHERE id = $1 RETURNING id", [id]);
      return res.rows.length > 0;
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("products-store", err.message, { message: "Error deleting product from DB" });
    }
  }
  return deleteProduct(id);
}

export const CATEGORY_MAP: Record<string, string> = {
  "Daily Essentials": "daily-essentials",
  "DAILY ECO ESSENTIALS": "daily-eco-essentials",
  "8 Herbs Thailam": "8-herbs-thailam",
  "Oudh & Perfumes": "oudh-perfumes",
  "Wooden Crafts": "wooden-crafts",
  "Divine Needs": "divine-needs",
  "Home Incense Needs": "home-incense-needs",
  "Bamboo Crafts": "bamboo-crafts",
};

const CATEGORIES_FILE = path.join(process.cwd(), "src", "data", "custom-categories.json");

export function getCategorySlugByName(name: string): string {
  try {
    if (fs.existsSync(CATEGORIES_FILE)) {
      const cats = JSON.parse(fs.readFileSync(CATEGORIES_FILE, "utf-8") || "[]");
      const found = cats.find((c: any) => c.name?.toLowerCase() === name.toLowerCase());
      if (found && found.slug) return found.slug;
    }
  } catch {}
  return (
    CATEGORY_MAP[name] ||
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
  );
}

export function getCustomProducts(): Product[] {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      fs.writeFileSync(DATA_FILE, "[]", "utf-8");
      return [];
    }
    const content = fs.readFileSync(DATA_FILE, "utf-8");
    return JSON.parse(content || "[]");
  } catch (err) {
    log.error("products-store", err, { message: "Error reading products DB" });
    return [];
  }
}

export function saveCustomProducts(products: Product[]): void {
  if (!jsonWritesAllowed()) return;
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(products, null, 2), "utf-8");
  } catch (err) {
    log.error("products-store", err, { message: "Error saving products DB" });
  }
}

export function decrementProductStockInJson(target: string, quantity: number): void {
  try {
    const products = getCustomProducts();
    const clean = target.toLowerCase().trim();
    const p = products.find(
      (prod) =>
        prod.id.toLowerCase() === clean ||
        prod.slug.toLowerCase() === clean ||
        prod.name.toLowerCase() === clean
    );
    if (p) {
      p.stock = Math.max(0, (Number(p.stock) || 0) - quantity);
      p.inStock = p.stock > 0;
      saveCustomProducts(products);
    }
  } catch (err) {
    log.error("products-store", err, { message: "decrementProductStockInJson error" });
  }
}

export async function decrementProductStockInDb(
  productIdOrSlugOrName: string,
  quantity: number
): Promise<boolean> {
  const qty = Math.max(1, Number(quantity) || 1);
  const target = String(productIdOrSlugOrName || "").trim();
  if (!target) return false;

  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query(
        `UPDATE products
         SET stock = GREATEST(0, stock - $1),
             in_stock = (GREATEST(0, stock - $1) > 0),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2 OR slug = $2 OR LOWER(TRIM(name)) = LOWER(TRIM($2))
         RETURNING id, name, stock, in_stock;`,
        [qty, target]
      );
      if (res.rows.length > 0) {
        return true;
      }
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("products-store", err.message, { message: "decrementProductStockInDb error" });
    }
  }

  decrementProductStockInJson(target, qty);
  return true;
}

// All products from Database for Admin / CRM (shows both Published and Unpublished)
export function getAllProducts(): Product[] {
  return getCustomProducts();
}

// Only Published products for Storefront / Shop (Unpublished are hidden)
export function getPublishedProducts(): Product[] {
  const all = getAllProducts();
  return all.filter((p) => p.status !== "Unpublished");
}

export function getProductBySlug(slug: string): Product | undefined {
  if (!slug) return undefined;
  const cleanSlug = decodeURIComponent(slug).toLowerCase().trim();
  const all = getAllProducts();
  return all.find(
    (p) =>
      p.slug?.toLowerCase().trim() === cleanSlug ||
      p.id?.toLowerCase().trim() === cleanSlug
  );
}

export function getProductById(id: string): Product | undefined {
  const all = getAllProducts();
  return all.find((p) => p.id === id);
}

export function getProductsByCategory(categorySlug: string): Product[] {
  if (!categorySlug) return [];
  const cleanCatSlug = decodeURIComponent(categorySlug).toLowerCase().trim();
  return getPublishedProducts().filter(
    (p) =>
      p.categorySlug?.toLowerCase().trim() === cleanCatSlug ||
      (Array.isArray(p.collectionTags) &&
        p.collectionTags.some((t) => t.toLowerCase().trim() === cleanCatSlug))
  );
}

export function getFeaturedProducts(): Product[] {
  const published = getPublishedProducts();
  const featured = published.filter((p) => p.isFeatured);
  return featured.length > 0 ? featured : published.slice(0, 4);
}

export function addProduct(product: Partial<Product>): Product {
  const custom = getCustomProducts();

  const categoryName = product.category || "Daily Essentials";
  const categorySlug = product.categorySlug || getCategorySlugByName(categoryName);

  const fallbackImage =
    product.image ||
    product.images?.[0] ||
    "/images/drbeepys/prod-dual-tooth-comb.jpg";

  const mainVariant = product.variants && product.variants.length > 0 ? product.variants[0] : null;
  const finalWeight = product.weight || mainVariant?.size || "Standard";
  const finalPrice = Number(product.price) || Number(mainVariant?.price) || 0;
  const finalMrp = product.mrp && Number(product.mrp) > 0
    ? Number(product.mrp)
    : (mainVariant?.mrp && Number(mainVariant.mrp) > 0
      ? Number(mainVariant.mrp)
      : (product.originalPrice && Number(product.originalPrice) > 0 ? Number(product.originalPrice) : undefined));

  const newProduct: Product = {
    id: product.id || `db-prod-${Date.now()}`,
    slug:
      product.slug ||
      (product.name || "new-product")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, ""),
    name: product.name || "Untitled Product",
    displayName: product.displayName ? String(product.displayName).trim() : undefined,
    sku: product.sku ? String(product.sku).trim() : undefined,
    weight: finalWeight,
    price: finalPrice,
    originalPrice: finalMrp,
    mrp: finalMrp,
    offerLabel: product.offerLabel ? String(product.offerLabel).trim() : undefined,
    offerBadge: product.offerBadge ? String(product.offerBadge).trim() : undefined,
    image: fallbackImage,
    images: product.images && product.images.length > 0 ? product.images : [fallbackImage],
    category: categoryName,
    categorySlug: categorySlug,
    collectionTags: Array.isArray(product.collectionTags) ? product.collectionTags : [],
    rating: product.rating !== undefined ? Number(product.rating) : 0,
    reviewCount: product.reviewCount || 0,
    description: product.description || "",
    inStock: product.inStock !== undefined ? product.inStock : (Number(product.stock ?? 50) > 0),
    stock: product.stock !== undefined ? Number(product.stock) : 50,
    lowStockThreshold: product.lowStockThreshold !== undefined ? Number(product.lowStockThreshold) : 5,
    status: product.status || "Published",
    variants: product.variants || [],
    organicCert: product.organicCert || undefined,
    badge: product.badge || undefined,
    isFeatured: Boolean(product.isFeatured),
    salesCountMode: product.salesCountMode || "website",
    manualSalesCount: product.manualSalesCount !== undefined ? Math.max(0, Number(product.manualSalesCount)) : 0,
    benefits: Array.isArray(product.benefits)
      ? product.benefits.map((b) => String(b).trim()).filter(Boolean)
      : [],
    shippingAmount: product.shippingAmount !== undefined ? Number(product.shippingAmount) : 40,
    hsnCode: product.hsnCode !== undefined ? String(product.hsnCode).trim() : "",
    nutrition: product.nutrition || undefined,
    metaTitle: product.metaTitle || product.name || undefined,
    metaDescription: product.metaDescription || product.description || undefined,
    wholesaleEligible: Boolean(product.wholesaleEligible),
    wholesalePrice: product.wholesalePrice !== undefined ? Number(product.wholesalePrice) : undefined,
    minOrderQty: product.minOrderQty !== undefined ? Number(product.minOrderQty) : 1,
    usageDurationDays: product.usageDurationDays !== undefined && Number(product.usageDurationDays) > 0 ? Number(product.usageDurationDays) : undefined,
    resaleReminderDaysBefore: product.resaleReminderDaysBefore !== undefined ? Number(product.resaleReminderDaysBefore) : undefined,
  };

  // Add to the front of DB list
  custom.unshift(newProduct);
  saveCustomProducts(custom);
  syncProductToPostgres(newProduct);

  return newProduct;
}

export function updateProduct(id: string, updates: Partial<Product>): Product | null {
  const custom = getCustomProducts();
  const index = custom.findIndex((p) => p.id === id);

  if (index === -1) {
    return null;
  }

  const categoryName = updates.category;
  const categorySlug = categoryName ? (updates.categorySlug || getCategorySlugByName(categoryName)) : undefined;

  const mainVariant = updates.variants && updates.variants.length > 0 ? updates.variants[0] : null;
  const finalWeight = updates.weight || mainVariant?.size;
  const finalPrice = updates.price !== undefined ? Number(updates.price) : (mainVariant?.price !== undefined ? Number(mainVariant.price) : undefined);
  const finalMrp = updates.mrp !== undefined ? Number(updates.mrp) : (mainVariant?.mrp !== undefined ? Number(mainVariant.mrp) : undefined);

  const existing = custom[index];
  const updated: Product = {
    ...existing,
    ...updates,
    category: categoryName || existing.category,
    categorySlug: categorySlug || existing.categorySlug,
    weight: finalWeight || existing.weight,
    price: finalPrice !== undefined ? finalPrice : existing.price,
    originalPrice: updates.originalPrice !== undefined ? updates.originalPrice : existing.originalPrice,
    mrp: updates.mrp !== undefined ? updates.mrp : existing.mrp,
    displayName: updates.displayName !== undefined ? updates.displayName : existing.displayName,
    offerLabel: updates.offerLabel !== undefined ? updates.offerLabel : existing.offerLabel,
    offerBadge: updates.offerBadge !== undefined ? updates.offerBadge : existing.offerBadge,
    collectionTags: updates.collectionTags !== undefined ? updates.collectionTags : (existing.collectionTags || []),
    sku: updates.sku !== undefined ? updates.sku : existing.sku,
    lowStockThreshold: updates.lowStockThreshold !== undefined ? Number(updates.lowStockThreshold) : (existing.lowStockThreshold ?? 5),
    wholesaleEligible: updates.wholesaleEligible !== undefined ? Boolean(updates.wholesaleEligible) : existing.wholesaleEligible,
    wholesalePrice: updates.wholesalePrice !== undefined ? updates.wholesalePrice : existing.wholesalePrice,
    minOrderQty: updates.minOrderQty !== undefined ? updates.minOrderQty : existing.minOrderQty,
    usageDurationDays: updates.usageDurationDays !== undefined ? (Number(updates.usageDurationDays) > 0 ? Number(updates.usageDurationDays) : undefined) : existing.usageDurationDays,
    resaleReminderDaysBefore: updates.resaleReminderDaysBefore !== undefined ? Number(updates.resaleReminderDaysBefore) : existing.resaleReminderDaysBefore,
    stock: updates.stock !== undefined ? Number(updates.stock) : existing.stock,
    inStock: updates.stock !== undefined ? Number(updates.stock) > 0 : existing.inStock,
    // Archive state only changes through setProductArchived()
    status:
      isProductArchived(existing) || updates.status === "Archived"
        ? existing.status || "Published"
        : updates.status || existing.status || "Published",
    variants: updates.variants || existing.variants || [],
    benefits: updates.benefits !== undefined
      ? (Array.isArray(updates.benefits) ? updates.benefits.map((b) => String(b).trim()).filter(Boolean) : [])
      : existing.benefits || [],
    images: updates.images || existing.images || [existing.image],
    image: updates.image || (updates.images && updates.images[0]) || existing.image,
    hsnCode: updates.hsnCode !== undefined ? String(updates.hsnCode).trim() : (existing.hsnCode || ""),
    isFeatured: updates.isFeatured !== undefined ? Boolean(updates.isFeatured) : Boolean(existing.isFeatured),
    salesCountMode: updates.salesCountMode !== undefined ? updates.salesCountMode : (existing.salesCountMode || "website"),
    manualSalesCount: updates.manualSalesCount !== undefined ? Math.max(0, Number(updates.manualSalesCount)) : (existing.manualSalesCount || 0),
    metaTitle: updates.metaTitle !== undefined ? updates.metaTitle : existing.metaTitle,
    metaDescription: updates.metaDescription !== undefined ? updates.metaDescription : existing.metaDescription,
  };

  custom[index] = updated;
  saveCustomProducts(custom);
  syncProductToPostgres(updated);
  return updated;
}

/**
 * Archive (retire) or restore a product. Archived products keep their data and order history but never
 * appear on the storefront, in search, the sitemap or cart pricing, and lose their featured slot.
 * Restoring brings the product back as Unpublished so it can be reviewed before going live again.
 */
export async function setProductArchived(id: string, archived: boolean): Promise<Product | null> {
  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query(
        `UPDATE products SET
           status = CASE WHEN $2::boolean THEN 'Archived' ELSE 'Unpublished' END,
           archived_at = CASE WHEN $2::boolean THEN COALESCE(archived_at, NOW()) ELSE NULL END,
           is_featured = CASE WHEN $2::boolean THEN FALSE ELSE is_featured END,
           updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
         RETURNING *`,
        [id, archived]
      );
      return res.rows.length ? mapDbRowToProduct(res.rows[0]) : null;
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("products-store", err.message, { message: "Error archiving product in DB" });
    }
  }
  const custom = getCustomProducts();
  const index = custom.findIndex((p) => p.id === id);
  if (index === -1) return null;
  const next: Product & { archivedAt?: string } = {
    ...custom[index],
    status: archived ? "Archived" : "Unpublished",
    isFeatured: archived ? false : custom[index].isFeatured,
    archivedAt: archived ? new Date().toISOString() : undefined,
  };
  custom[index] = next;
  saveCustomProducts(custom);
  return next;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Creates an unpublished draft copy of a product: "<name> (copy)", unique slug "<slug>-copy-N",
 * same images, pricing and content, stock 0, no SKU (SKUs must stay unique), not featured,
 * no ratings/sales carried over.
 */
export async function duplicateProduct(id: string): Promise<Product | null> {
  const source = await getProductByIdFromDb(id);
  if (!source) return null;

  const all = await getProductsFromDb();
  const taken = new Set(all.map((p) => (p.slug || "").toLowerCase()));
  const base = slugify(source.slug || source.name) || "product";
  let n = 1;
  while (taken.has(`${base}-copy-${n}`)) n++;
  const slug = `${base}-copy-${n}`;

  const draft: Partial<Product> = {
    id: `prod-${Date.now()}`,
    slug,
    name: `${source.name} (copy)`,
    displayName: source.displayName ? `${source.displayName} (copy)` : undefined,
    sku: undefined,
    weight: source.weight,
    price: source.price,
    originalPrice: source.originalPrice,
    mrp: source.mrp,
    offerLabel: source.offerLabel,
    offerBadge: source.offerBadge,
    image: source.image,
    images: source.images && source.images.length ? [...source.images] : [source.image],
    category: source.category,
    categorySlug: source.categorySlug,
    collectionTags: source.collectionTags ? [...source.collectionTags] : [],
    rating: 0,
    reviewCount: 0,
    description: source.description,
    inStock: false,
    stock: 0,
    lowStockThreshold: source.lowStockThreshold,
    status: "Unpublished",
    variants: (source.variants || []).map((v) => ({ size: v.size, price: v.price, mrp: v.mrp })),
    benefits: source.benefits ? [...source.benefits] : [],
    hsnCode: source.hsnCode,
    isFeatured: false,
    salesCountMode: "website",
    manualSalesCount: 0,
    metaTitle: source.metaTitle ? `${source.metaTitle} (copy)` : undefined,
    metaDescription: source.metaDescription,
    wholesaleEligible: source.wholesaleEligible,
    wholesalePrice: source.wholesalePrice,
    minOrderQty: source.minOrderQty,
    usageDurationDays: source.usageDurationDays,
    resaleReminderDaysBefore: source.resaleReminderDaysBefore,
  };

  const created = await addProductToDb(draft);
  if (!getDbPool()) return created;

  // The DB insert covers the core columns; copy the remaining catalogue fields onto the draft
  const extras: Partial<Product> = {
    displayName: draft.displayName,
    offerLabel: draft.offerLabel,
    offerBadge: draft.offerBadge,
    collectionTags: draft.collectionTags,
    lowStockThreshold: draft.lowStockThreshold,
    wholesaleEligible: draft.wholesaleEligible,
    wholesalePrice: draft.wholesalePrice,
    minOrderQty: draft.minOrderQty,
    usageDurationDays: draft.usageDurationDays,
    resaleReminderDaysBefore: draft.resaleReminderDaysBefore,
  };
  for (const key of Object.keys(extras) as (keyof Product)[]) {
    if (extras[key] === undefined) delete extras[key];
  }
  return (await updateProductInDb(created.id, { ...extras, stock: 0 })) || created;
}

export function deleteProduct(id: string): boolean {
  const custom = getCustomProducts();
  const filtered = custom.filter((p) => p.id !== id);
  if (filtered.length !== custom.length) {
    saveCustomProducts(filtered);
    deleteProductFromDb(id).catch(() => {});
    return true;
  }
  return false;
}
