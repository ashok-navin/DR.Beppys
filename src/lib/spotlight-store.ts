import fs from "fs";
import path from "path";
import type { Product } from "@/types";
import { getDbPool } from "./db";
import { rethrowIfDatabaseRequired, jsonWritesAllowed } from "./data-mode";
import { getProductByIdFromDb, isProductPubliclyVisible } from "./products-store";
import { log } from "./logger";

export interface SpotlightVariant {
  size: string;
  price: number;
  mrp?: number;
  isPopular?: boolean;
}

export interface SpotlightFeature {
  title: string;
  icon?: string;
}

export interface SpotlightProductData {
  enabled: boolean;
  /** The real catalogue product this spotlight sells (spotlight_product.product_id). */
  productId?: string | null;
  badge: string;
  title: string;
  description: string;
  image: string;
  rating?: number;
  reviewCount?: number;
  features: SpotlightFeature[];
  variants: SpotlightVariant[];
  trustBadges?: {
    securePackagingText: string;
    freshDeliveryText: string;
  };
  /**
   * Resolved on read, never stored: the linked product when it is published (not archived / unpublished).
   * Its id, prices and stock are what the storefront uses for Add to Cart.
   */
  linkedProduct?: Product | null;
  /** Resolved on read: a product is linked but is not currently available in the shop. */
  linkedProductUnavailable?: boolean;
}

/**
 * Prices shown in the spotlight always come from the linked product (its variants, or its base price).
 * Without an available linked product there is no price and no Add to Cart (the section shows "View in shop").
 */
export function variantsFromProduct(product: Product): SpotlightVariant[] {
  if (product.variants && product.variants.length > 0) {
    return product.variants
      .map((v, i) => ({
        size: v.size || product.weight || `Option ${i + 1}`,
        price: Number(v.price ?? product.price) || 0,
        mrp: v.mrp && Number(v.mrp) > Number(v.price ?? product.price) ? Number(v.mrp) : undefined,
        isPopular: i === 0,
      }))
      .filter((v) => v.price > 0);
  }
  const price = Number(product.price) || 0;
  if (price <= 0) return [];
  return [
    {
      size: product.weight || "Standard",
      price,
      mrp: product.mrp && Number(product.mrp) > price ? Number(product.mrp) : undefined,
      isPopular: true,
    },
  ];
}

/** Attaches the linked product (if available) and derives the displayed prices from it. */
export async function resolveSpotlightProduct(data: SpotlightProductData): Promise<SpotlightProductData> {
  const productId = data.productId ? String(data.productId) : "";
  if (!productId) {
    return { ...data, productId: null, linkedProduct: null, linkedProductUnavailable: false, variants: [] };
  }
  const product = await getProductByIdFromDb(productId);
  if (!product || !isProductPubliclyVisible(product)) {
    return { ...data, productId, linkedProduct: null, linkedProductUnavailable: true, variants: [] };
  }
  return {
    ...data,
    productId,
    title: data.title || product.displayName || product.name,
    description: data.description || product.description,
    image: data.image || product.image,
    linkedProduct: product,
    linkedProductUnavailable: false,
    variants: variantsFromProduct(product),
  };
}

const DATA_FILE = path.join(process.cwd(), "src", "data", "spotlight-product.json");

const DEFAULT_SPOTLIGHT: SpotlightProductData = {
  enabled: true,
  badge: "DAILY ECO ESSENTIALS",
  title: "Bamboo Hair Comb",
  description:
    "Made of exquisite Bamboo. Designed for deep combing and ideal for use with coconut oil.",
  image: "/images/drbeepys/prod-bamboo-comb.jpg",
  rating: 0,
  reviewCount: 0,
  features: [
    { title: "Exquisite Bamboo", icon: "leaf" },
    { title: "Deep Combing", icon: "sparkles" },
    { title: "Coconut Oil Friendly", icon: "drop" },
  ],
  variants: [
    { size: "Standard (60% Intro Offer)", price: 380, isPopular: true },
  ],
  trustBadges: {
    securePackagingText: "Careful Packaging",
    freshDeliveryText: "Pan-India Dispatch",
  },
};

export function mapDbRowToSpotlight(row: any): SpotlightProductData {
  let features = DEFAULT_SPOTLIGHT.features;
  if (Array.isArray(row.features_json)) {
    features = row.features_json;
  } else if (typeof row.features_json === "string") {
    try {
      features = JSON.parse(row.features_json);
    } catch {}
  }

  let variants = DEFAULT_SPOTLIGHT.variants;
  if (Array.isArray(row.variants_json)) {
    variants = row.variants_json;
  } else if (typeof row.variants_json === "string") {
    try {
      variants = JSON.parse(row.variants_json);
    } catch {}
  }

  let trustBadges = DEFAULT_SPOTLIGHT.trustBadges;
  if (row.trust_badges_json && typeof row.trust_badges_json === "object") {
    trustBadges = row.trust_badges_json;
  } else if (typeof row.trust_badges_json === "string") {
    try {
      trustBadges = JSON.parse(row.trust_badges_json);
    } catch {}
  }

  return {
    enabled: row.enabled !== false,
    productId: row.product_id ? String(row.product_id) : null,
    badge: row.badge || "OUR SIGNATURE PRODUCT",
    title: row.title || "BAMBOO HAIR COMB",
    description: row.description || "",
    image: row.image || "/images/drbeepys/prod-bamboo-comb.jpg",
    // Ratings come only from real reviews; never default to an invented score
    rating: Number(row.rating) || 0,
    reviewCount: Number(row.review_count) || 0,
    features,
    variants,
    trustBadges,
  };
}

/** Stored spotlight settings, without resolving the linked product. */
async function readStoredSpotlight(): Promise<SpotlightProductData> {
  try {
    const pool = getDbPool();
    if (pool) {
      const res = await pool.query("SELECT * FROM spotlight_product WHERE id = 1 LIMIT 1");
      if (res.rows.length > 0) {
        return mapDbRowToSpotlight(res.rows[0]);
      }
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("spotlight-store", err.message, { message: "spotlight-store getSpotlightProductFromDb error" });
  }

  return getSpotlightProduct();
}

/** Spotlight for display: stored settings + the linked product with its real prices and stock. */
export async function getSpotlightProductFromDb(): Promise<SpotlightProductData> {
  return resolveSpotlightProduct(await readStoredSpotlight());
}

/** Only the fields an admin may store. Prices are never stored from the form: they come from the product. */
function editableSpotlightFields(data: Partial<SpotlightProductData>): Partial<SpotlightProductData> {
  const out: Partial<SpotlightProductData> = {};
  if (data.enabled !== undefined) out.enabled = Boolean(data.enabled);
  if (data.productId !== undefined) out.productId = data.productId ? String(data.productId).trim() : null;
  if (data.badge !== undefined) out.badge = String(data.badge ?? "");
  if (data.title !== undefined) out.title = String(data.title ?? "");
  if (data.description !== undefined) out.description = String(data.description ?? "");
  if (data.image !== undefined) out.image = String(data.image ?? "");
  if (Array.isArray(data.features)) {
    out.features = data.features
      .map((f) => ({ title: String(f?.title ?? "").trim(), icon: f?.icon ? String(f.icon) : undefined }))
      .filter((f) => f.title);
  }
  if (data.trustBadges) out.trustBadges = data.trustBadges;
  return out;
}

export async function saveSpotlightProductToDb(rawData: Partial<SpotlightProductData>): Promise<SpotlightProductData> {
  const data = editableSpotlightFields(rawData);
  try {
    const pool = getDbPool();
    if (pool) {
      const current = await readStoredSpotlight();
      const updated: SpotlightProductData = {
        ...current,
        ...data,
        features: data.features ?? current.features,
        variants: data.variants ?? current.variants,
        trustBadges: {
          securePackagingText:
            data.trustBadges?.securePackagingText ??
            current.trustBadges?.securePackagingText ??
            "Secure Packaging",
          freshDeliveryText:
            data.trustBadges?.freshDeliveryText ??
            current.trustBadges?.freshDeliveryText ??
            "Fresh delivery",
        },
      };

      await pool.query(
        `INSERT INTO spotlight_product (id, enabled, badge, title, description, image, rating, review_count, features_json, variants_json, trust_badges_json, product_id, updated_at)
         VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, CURRENT_TIMESTAMP)
         ON CONFLICT (id) DO UPDATE SET
           enabled = EXCLUDED.enabled,
           badge = EXCLUDED.badge,
           title = EXCLUDED.title,
           description = EXCLUDED.description,
           image = EXCLUDED.image,
           rating = EXCLUDED.rating,
           review_count = EXCLUDED.review_count,
           features_json = EXCLUDED.features_json,
           variants_json = EXCLUDED.variants_json,
           trust_badges_json = EXCLUDED.trust_badges_json,
           product_id = EXCLUDED.product_id,
           updated_at = CURRENT_TIMESTAMP`,
        [
          updated.enabled,
          updated.badge,
          updated.title,
          updated.description,
          updated.image,
          updated.rating || 0,
          updated.reviewCount || 0,
          JSON.stringify(updated.features),
          JSON.stringify(updated.variants),
          JSON.stringify(updated.trustBadges),
          updated.productId || null,
        ]
      );

      return resolveSpotlightProduct(updated);
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("spotlight-store", err.message, { message: "spotlight-store saveSpotlightProductToDb error" });
  }

  return resolveSpotlightProduct(saveSpotlightProduct(data));
}

// ================= Legacy File Helpers (Fallback Only) =================
export function getSpotlightProduct(): SpotlightProductData {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      return DEFAULT_SPOTLIGHT;
    }
    const content = fs.readFileSync(DATA_FILE, "utf-8");
    const parsed = JSON.parse(content || "{}");
    return { ...DEFAULT_SPOTLIGHT, ...parsed };
  } catch (err) {
    log.error("spotlight-store", err, { message: "Error reading spotlight data file" });
    return DEFAULT_SPOTLIGHT;
  }
}

export function saveSpotlightProduct(data: Partial<SpotlightProductData>): SpotlightProductData {
  if (!jsonWritesAllowed()) return { ...getSpotlightProduct(), ...data } as SpotlightProductData;
  try {
    const current = getSpotlightProduct();
    const updated: SpotlightProductData = {
      ...current,
      ...data,
      features: data.features ?? current.features,
      variants: data.variants ?? current.variants,
      trustBadges: {
        securePackagingText:
          data.trustBadges?.securePackagingText ??
          current.trustBadges?.securePackagingText ??
          "Secure Packaging",
        freshDeliveryText:
          data.trustBadges?.freshDeliveryText ??
          current.trustBadges?.freshDeliveryText ??
          "Fresh delivery",
      },
    };

    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const { linkedProduct: _lp, linkedProductUnavailable: _lu, ...toStore } = updated;
    fs.writeFileSync(DATA_FILE, JSON.stringify(toStore, null, 2), "utf-8");
    return updated;
  } catch (err) {
    log.error("spotlight-store", err, { message: "Error writing spotlight data file" });
    throw new Error("Failed to save spotlight product data");
  }
}
