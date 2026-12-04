import fs from "fs";
import path from "path";
import { Category } from "@/types";
import { getAllProducts } from "@/lib/products-store";
import { getDbPool } from "./db";
import { rethrowIfDatabaseRequired, jsonWritesAllowed } from "./data-mode";
import { log } from "./logger";

const DATA_FILE = path.join(process.cwd(), "src", "data", "custom-categories.json");

export function mapDbRowToCategory(row: any): Category {
  return {
    id: String(row.id),
    slug: String(row.slug || ""),
    name: String(row.name || "Untitled Category"),
    image: row.image || "/images/drbeepys/cat-daily-essentials.jpg",
    bannerImage: row.banner_image || row.image || "/images/drbeepys/cat-daily-essentials.jpg",
    description: row.description || "",
    itemCount: row.live_count !== undefined ? Number(row.live_count) : Number(row.item_count) || 0,
    status: row.status || "Published",
    parentId: row.parent_id || null,
    collectionLabel: row.collection_label || undefined,
    displayOrder: row.display_order !== undefined && row.display_order !== null ? Number(row.display_order) : 0,
    menuVisible: row.menu_visible !== false,
    seoTitle: row.seo_title || undefined,
    seoDescription: row.seo_description || undefined,
  };
}

export async function getCategoriesFromDb(status?: string): Promise<Category[]> {
  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query(`
        SELECT c.*,
               (
                 SELECT COUNT(*)
                 FROM products p
                 WHERE (
                   LOWER(TRIM(p.category_slug)) = LOWER(TRIM(c.slug))
                   OR LOWER(TRIM(p.category_name)) = LOWER(TRIM(c.name))
                   OR (p.collection_tags IS NOT NULL AND p.collection_tags::text ILIKE '%' || c.slug || '%')
                 )
                 AND (p.status IS NULL OR p.status NOT IN ('Unpublished', 'Archived'))
                 AND p.archived_at IS NULL
               ) as live_count
        FROM categories c
        ORDER BY COALESCE(c.display_order, 0) ASC, c.created_at ASC NULLS LAST, c.id ASC;
      `);
      const cats = res.rows.map(mapDbRowToCategory);
      if (status === "published") {
        return cats.filter((c) => c.status !== "Unpublished" && c.status !== "Archived");
      }
      return cats;
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("categories-store", err.message, { message: "Error fetching categories from DB" });
    }
  }
  return status === "published" ? getPublishedCategories() : getAllCategories();
}

export async function getCategoryByIdFromDb(id: string): Promise<Category | null> {
  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query("SELECT * FROM categories WHERE id = $1", [id]);
      if (res.rows.length > 0) return mapDbRowToCategory(res.rows[0]);
      return null;
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("categories-store", err.message, { message: "Error fetching category by id from DB" });
    }
  }
  return getAllCategories().find((c) => c.id === id) || null;
}

export async function getCategoryBySlugFromDb(slug: string): Promise<Category | null> {
  const clean = decodeURIComponent(slug).toLowerCase().trim();
  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query(
        "SELECT * FROM categories WHERE LOWER(TRIM(slug)) = $1 OR LOWER(TRIM(id)) = $1 LIMIT 1",
        [clean]
      );
      if (res.rows.length > 0) return mapDbRowToCategory(res.rows[0]);
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("categories-store", err.message, { message: "Error fetching category by slug from DB" });
    }
  }
  return getCategoryBySlug(slug) || null;
}

export async function addCategoryToDb(data: Partial<Category>): Promise<Category> {
  const pool = getDbPool();
  const name = data.name?.trim() || "New Category";
  const slug =
    data.slug?.trim() ||
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  const id = data.id || `cat-${Date.now()}`;
  const image = data.image?.trim() || "/images/drbeepys/cat-daily-essentials.jpg";
  const bannerImage = data.bannerImage?.trim() || image;
  const description = data.description?.trim() || "";
  const status = data.status || "Published";
  const parentId = data.parentId || null;
  const collectionLabel = data.collectionLabel?.trim() || null;
  const displayOrder = data.displayOrder !== undefined ? Number(data.displayOrder) : 0;
  const menuVisible = data.menuVisible !== false;
  const seoTitle = data.seoTitle?.trim() || `${name} | Dr Beppy's`;
  const seoDescription = data.seoDescription?.trim() || description;

  if (pool) {
    try {
      const query = `
        INSERT INTO categories (
          id, slug, name, image, banner_image, description, item_count, status,
          parent_id, collection_label, display_order, menu_visible, seo_title, seo_description,
          created_at, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        RETURNING *;
      `;
      const res = await pool.query(query, [
        id,
        slug,
        name,
        image,
        bannerImage,
        description,
        0,
        status,
        parentId,
        collectionLabel,
        displayOrder,
        menuVisible,
        seoTitle,
        seoDescription,
      ]);
      try {
        addCategory({ ...data, id, slug, name, image, bannerImage, description, status });
      } catch {}
      return mapDbRowToCategory(res.rows[0]);
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("categories-store", err.message, { message: "Error adding category to DB" });
    }
  }
  return addCategory(data);
}

export async function updateCategoryInDb(id: string, updates: Partial<Category>): Promise<Category | null> {
  const pool = getDbPool();
  if (pool) {
    try {
      const existingRes = await pool.query("SELECT * FROM categories WHERE id = $1", [id]);
      if (existingRes.rows.length === 0) return null;
      const existing = existingRes.rows[0];

      const name = updates.name !== undefined ? updates.name.trim() : existing.name;
      const slug = updates.slug !== undefined ? updates.slug.trim() : existing.slug;
      const image = updates.image !== undefined ? updates.image.trim() : existing.image;
      const bannerImage = updates.bannerImage !== undefined ? updates.bannerImage.trim() : existing.banner_image;
      const description = updates.description !== undefined ? updates.description.trim() : existing.description;
      const status = updates.status || existing.status;
      const parentId = updates.parentId !== undefined ? (updates.parentId || null) : existing.parent_id;
      const collectionLabel = updates.collectionLabel !== undefined ? (updates.collectionLabel || null) : existing.collection_label;
      const displayOrder = updates.displayOrder !== undefined ? Number(updates.displayOrder) : Number(existing.display_order || 0);
      const menuVisible = updates.menuVisible !== undefined ? Boolean(updates.menuVisible) : existing.menu_visible !== false;
      const seoTitle = updates.seoTitle !== undefined ? updates.seoTitle : existing.seo_title;
      const seoDescription = updates.seoDescription !== undefined ? updates.seoDescription : existing.seo_description;

      const query = `
        UPDATE categories SET
          name = $2,
          slug = $3,
          image = $4,
          banner_image = $5,
          description = $6,
          status = $7,
          parent_id = $8,
          collection_label = $9,
          display_order = $10,
          menu_visible = $11,
          seo_title = $12,
          seo_description = $13,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        RETURNING *;
      `;
      const res = await pool.query(query, [
        id,
        name,
        slug,
        image,
        bannerImage,
        description,
        status,
        parentId,
        collectionLabel,
        displayOrder,
        menuVisible,
        seoTitle,
        seoDescription,
      ]);
      try {
        updateCategory(id, updates);
      } catch {}
      return mapDbRowToCategory(res.rows[0]);
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("categories-store", err.message, { message: "Error updating category in DB" });
    }
  }
  return updateCategory(id, updates);
}

export async function countProductsInCategory(categoryIdOrSlug: string): Promise<number> {
  const all = await getCategoriesFromDb();
  const cat = all.find((c) => c.id === categoryIdOrSlug || c.slug === categoryIdOrSlug);
  if (!cat) return 0;

  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM products WHERE LOWER(TRIM(category_slug)) = LOWER(TRIM($1)) OR LOWER(TRIM(category_name)) = LOWER(TRIM($2))`,
        [cat.slug, cat.name]
      );
      return Number(res.rows[0]?.cnt || 0);
    } catch (dbErr) {
      rethrowIfDatabaseRequired(dbErr);}
  }

  return getAllProducts().filter(
    (p) =>
      p.categorySlug?.toLowerCase() === cat.slug.toLowerCase() ||
      p.category?.toLowerCase() === cat.name.toLowerCase()
  ).length;
}

export async function deleteCategoryFromDb(id: string): Promise<{ deleted: boolean; error?: string }> {
  const assignedCount = await countProductsInCategory(id);
  if (assignedCount > 0) {
    return {
      deleted: false,
      error: `Cannot delete category with ${assignedCount} assigned product(s). Archive/unpublish it or reassign products first.`,
    };
  }

  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query("DELETE FROM categories WHERE id = $1 RETURNING id", [id]);
      deleteCategory(id);
      return { deleted: res.rows.length > 0 };
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("categories-store", err.message, { message: "Error deleting category from DB" });
    }
  }
  return { deleted: deleteCategory(id) };
}

export function getCustomCategories(): Category[] {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      return [];
    }
    const content = fs.readFileSync(DATA_FILE, "utf-8");
    const list: Category[] = JSON.parse(content || "[]");
    return list.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  } catch (err) {
    log.error("categories-store", err, { message: "Error reading categories DB" });
    return [];
  }
}

export function saveCustomCategories(categories: Category[]): void {
  if (!jsonWritesAllowed()) return;
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(categories, null, 2), "utf-8");
  } catch (err) {
    log.error("categories-store", err, { message: "Error saving categories" });
  }
}

function attachLiveItemCount(categories: Category[]): Category[] {
  try {
    const allProducts = getAllProducts().filter((p) => p.status !== "Unpublished" && p.status !== "Archived");
    return categories.map((c) => {
      const count = allProducts.filter(
        (p) =>
          p.categorySlug?.toLowerCase() === c.slug.toLowerCase() ||
          p.category?.toLowerCase() === c.name.toLowerCase() ||
          (Array.isArray(p.collectionTags) &&
            p.collectionTags.some((t) => t.toLowerCase() === c.slug.toLowerCase()))
      ).length;
      return { ...c, itemCount: count };
    });
  } catch {
    return categories;
  }
}

export function getAllCategories(): Category[] {
  const cats = getCustomCategories();
  return attachLiveItemCount(cats);
}

export function getPublishedCategories(): Category[] {
  const all = getAllCategories();
  return all.filter((c) => c.status !== "Unpublished" && c.status !== "Archived");
}

export function getCategoryBySlug(slug: string): Category | undefined {
  if (!slug) return undefined;
  const clean = decodeURIComponent(slug).toLowerCase().trim();
  const all = getAllCategories();
  return all.find((c) => c.slug?.toLowerCase().trim() === clean || c.id?.toLowerCase().trim() === clean);
}

export function addCategory(data: Partial<Category>): Category {
  const categories = getCustomCategories();
  const name = data.name?.trim() || "New Category";
  const slug =
    data.slug?.trim() ||
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

  const newCategory: Category = {
    id: data.id || `cat-${Date.now()}`,
    slug,
    name,
    image: data.image?.trim() || "/images/drbeepys/cat-daily-essentials.jpg",
    bannerImage: data.bannerImage?.trim() || data.image?.trim() || "/images/drbeepys/cat-daily-essentials.jpg",
    description: data.description?.trim() || "",
    itemCount: 0,
    status: data.status || "Published",
    parentId: data.parentId || null,
    collectionLabel: data.collectionLabel || undefined,
    displayOrder: data.displayOrder !== undefined ? Number(data.displayOrder) : categories.length + 1,
    menuVisible: data.menuVisible !== false,
    seoTitle: data.seoTitle || `${name} | Dr Beppy's`,
    seoDescription: data.seoDescription || data.description || "",
  };

  categories.push(newCategory);
  saveCustomCategories(categories);
  return newCategory;
}

export function updateCategory(id: string, updates: Partial<Category>): Category | null {
  const categories = getCustomCategories();
  const index = categories.findIndex((c) => c.id === id);
  if (index === -1) return null;

  const existing = categories[index];
  const updated: Category = {
    ...existing,
    ...updates,
    name: updates.name?.trim() || existing.name,
    slug: updates.slug?.trim() || existing.slug,
    image: updates.image?.trim() || existing.image,
    bannerImage: updates.bannerImage !== undefined ? updates.bannerImage : existing.bannerImage,
    description: updates.description !== undefined ? updates.description.trim() : existing.description,
    status: updates.status || existing.status || "Published",
    parentId: updates.parentId !== undefined ? updates.parentId : existing.parentId,
    displayOrder: updates.displayOrder !== undefined ? Number(updates.displayOrder) : (existing.displayOrder ?? 0),
    menuVisible: updates.menuVisible !== undefined ? updates.menuVisible : (existing.menuVisible ?? true),
    seoTitle: updates.seoTitle !== undefined ? updates.seoTitle : existing.seoTitle,
    seoDescription: updates.seoDescription !== undefined ? updates.seoDescription : existing.seoDescription,
  };

  categories[index] = updated;
  saveCustomCategories(categories);
  return updated;
}

export function deleteCategory(id: string): boolean {
  const categories = getCustomCategories();
  const filtered = categories.filter((c) => c.id !== id);
  if (filtered.length !== categories.length) {
    saveCustomCategories(filtered);
    return true;
  }
  return false;
}
