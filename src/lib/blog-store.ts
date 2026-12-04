import fs from "fs";
import path from "path";
import { BlogPost, BlogCategory } from "@/types";
import { getDbPool } from "./db";
import { rethrowIfDatabaseRequired } from "./data-mode";
import { log } from "./logger";

const BLOGS_FILE = path.join(process.cwd(), "src", "data", "blogs.json");
const BLOG_CATS_FILE = path.join(process.cwd(), "src", "data", "blog-categories.json");

const DEFAULT_BLOG_CATEGORIES: BlogCategory[] = [
  { id: "bcat-1", slug: "eco-care", name: "Daily Eco Care", sortOrder: 1 },
  { id: "bcat-2", slug: "craftsmanship", name: "Neem & Bamboo Craft", sortOrder: 2 },
  { id: "bcat-3", slug: "botanical-living", name: "Botanical Living", sortOrder: 3 },
  { id: "bcat-4", slug: "brand-journal", name: "Brand Journal", sortOrder: 4 },
];

const DEFAULT_BLOG_POSTS: BlogPost[] = [
  {
    id: "blog-neem-wood-care",
    slug: "caring-for-your-neem-wood-and-bamboo-combs",
    title: "Caring for Your Neem Wood & Bamboo Combs",
    excerpt:
      "Simple everyday practices to keep handcrafted neem wood and bamboo combs clean, seasoned, and long-lasting.",
    content:
      "Handcrafted neem wood and bamboo combs are designed to be gentle during daily hair care.\n\nTo care for wooden combs naturally:\n1. Wipe with a dry soft cloth after regular use.\n2. Avoid soaking neem or bamboo combs in water for extended periods.\n3. Lightly season occasionally with a drop of natural oil such as coconut oil and wipe dry.\n\nNotice: Editorial guidance provided as general material care notes. Product-specific instructions may be updated via the Admin Blog CMS.",
    featuredImage: "/images/drbeepys/prod-dual-tooth-comb.jpg",
    author: "Dr Beppy's Editorial",
    status: "published",
    publishedAt: "2026-11-30T09:00:00.000Z",
    categoryId: "bcat-2",
    categoryName: "Neem & Bamboo Craft",
    tags: ["neem wood", "bamboo comb", "daily eco essentials"],
    relatedProductIds: ["db-prod-1", "db-prod-2", "db-prod-5"],
    metaTitle: "Caring for Your Neem Wood & Bamboo Combs | Dr Beppy's",
    metaDescription: "Simple material care tips for neem wood and bamboo hair combs.",
    createdAt: "2026-11-30T09:00:00.000Z",
    updatedAt: "2026-11-30T09:00:00.000Z",
  },
];

function readJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2), "utf-8");
      return fallback;
    }
    return JSON.parse(fs.readFileSync(filePath, "utf-8") || "[]");
  } catch {
    return fallback;
  }
}

function writeJson<T>(filePath: string, data: T): void {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
  } catch {}
}

function mapRow(row: any): BlogPost {
  const parseArr = (val: any): string[] => {
    if (Array.isArray(val)) return val;
    if (typeof val === "string") {
      try {
        const parsed = JSON.parse(val);
        return Array.isArray(parsed) ? parsed : [];
      } catch {}
    }
    return [];
  };

  return {
    id: String(row.id),
    slug: String(row.slug),
    title: String(row.title),
    excerpt: row.excerpt || "",
    content: row.content || "",
    featuredImage: row.featured_image || "/images/drbeepys/brand-story-banner.jpg",
    author: row.author || "Dr Beppy's Editorial",
    status: row.status === "published" ? "published" : "draft",
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : undefined,
    categoryId: row.category_id || undefined,
    categoryName: row.category_name || undefined,
    tags: parseArr(row.tags),
    relatedProductIds: parseArr(row.related_product_ids),
    metaTitle: row.meta_title || row.title,
    metaDescription: row.meta_description || row.excerpt || "",
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

export async function getBlogPostsFromDb(status?: string): Promise<BlogPost[]> {
  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query("SELECT * FROM blogs ORDER BY published_at DESC NULLS LAST, created_at DESC");
      const list = res.rows.map(mapRow);
      if (status === "published") return list.filter((p) => p.status === "published");
      return list;
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("blog-store", err.message, { message: "getBlogPostsFromDb error" });
    }
  }
  const all = readJson<BlogPost[]>(BLOGS_FILE, DEFAULT_BLOG_POSTS);
  return status === "published" ? all.filter((p) => p.status === "published") : all;
}

export async function getBlogPostBySlugFromDb(slug: string): Promise<BlogPost | null> {
  const clean = decodeURIComponent(slug).toLowerCase().trim();
  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query(
        "SELECT * FROM blogs WHERE LOWER(TRIM(slug)) = $1 OR LOWER(TRIM(id)) = $1 LIMIT 1",
        [clean]
      );
      if (res.rows.length > 0) return mapRow(res.rows[0]);
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("blog-store", err.message, { message: "getBlogPostBySlugFromDb error" });
    }
  }
  const all = readJson<BlogPost[]>(BLOGS_FILE, DEFAULT_BLOG_POSTS);
  return all.find((p) => p.slug.toLowerCase() === clean || p.id.toLowerCase() === clean) || null;
}

export async function addBlogPostToDb(body: Partial<BlogPost>): Promise<BlogPost> {
  const now = new Date().toISOString();
  const title = (body.title || "Untitled Post").trim();
  const slug =
    body.slug?.trim() ||
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  const status: "draft" | "published" = body.status === "published" ? "published" : "draft";
  const post: BlogPost = {
    id: body.id || `blog-${Date.now()}`,
    slug,
    title,
    excerpt: body.excerpt || "",
    content: body.content || "",
    featuredImage: body.featuredImage || "/images/drbeepys/brand-story-banner.jpg",
    author: body.author || "Dr Beppy's Editorial",
    status,
    publishedAt: status === "published" ? body.publishedAt || now : undefined,
    categoryId: body.categoryId || undefined,
    categoryName: body.categoryName || undefined,
    tags: Array.isArray(body.tags) ? body.tags : [],
    relatedProductIds: Array.isArray(body.relatedProductIds) ? body.relatedProductIds : [],
    metaTitle: body.metaTitle || title,
    metaDescription: body.metaDescription || body.excerpt || "",
    createdAt: now,
    updatedAt: now,
  };

  const all = readJson<BlogPost[]>(BLOGS_FILE, DEFAULT_BLOG_POSTS);
  all.unshift(post);
  writeJson(BLOGS_FILE, all);

  const pool = getDbPool();
  if (pool) {
    try {
      await pool.query(
        `INSERT INTO blogs (
          id, slug, title, excerpt, content, featured_image, author, status, published_at,
          category_id, category_name, tags, related_product_ids, meta_title, meta_description,
          created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
        ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, content = EXCLUDED.content`,
        [
          post.id,
          post.slug,
          post.title,
          post.excerpt,
          post.content,
          post.featuredImage,
          post.author,
          post.status,
          post.publishedAt || null,
          post.categoryId || null,
          post.categoryName || null,
          JSON.stringify(post.tags),
          JSON.stringify(post.relatedProductIds),
          post.metaTitle,
          post.metaDescription,
          post.createdAt,
          post.updatedAt,
        ]
      );
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("blog-store", err.message, { message: "addBlogPostToDb error" });
    }
  }
  return post;
}

export async function updateBlogPostInDb(id: string, updates: Partial<BlogPost>): Promise<BlogPost | null> {
  const all = readJson<BlogPost[]>(BLOGS_FILE, DEFAULT_BLOG_POSTS);
  const idx = all.findIndex((p) => p.id === id);
  const existing = idx >= 0 ? all[idx] : await getBlogPostBySlugFromDb(id);
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextStatus: "draft" | "published" =
    updates.status === "published" ? "published" : updates.status === "draft" ? "draft" : existing.status;

  const updated: BlogPost = {
    ...existing,
    ...updates,
    status: nextStatus,
    publishedAt:
      nextStatus === "published"
        ? existing.publishedAt || updates.publishedAt || now
        : existing.publishedAt,
    updatedAt: now,
  };

  if (idx >= 0) {
    all[idx] = updated;
    writeJson(BLOGS_FILE, all);
  }

  const pool = getDbPool();
  if (pool) {
    try {
      await pool.query(
        `UPDATE blogs SET
          slug = $2, title = $3, excerpt = $4, content = $5, featured_image = $6,
          author = $7, status = $8, published_at = $9, category_id = $10, category_name = $11,
          tags = $12, related_product_ids = $13, meta_title = $14, meta_description = $15, updated_at = $16
         WHERE id = $1`,
        [
          id,
          updated.slug,
          updated.title,
          updated.excerpt || "",
          updated.content || "",
          updated.featuredImage || "",
          updated.author,
          updated.status,
          updated.publishedAt || null,
          updated.categoryId || null,
          updated.categoryName || null,
          JSON.stringify(updated.tags || []),
          JSON.stringify(updated.relatedProductIds || []),
          updated.metaTitle || updated.title,
          updated.metaDescription || "",
          now,
        ]
      );
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("blog-store", err.message, { message: "updateBlogPostInDb error" });
    }
  }
  return updated;
}

export async function deleteBlogPostFromDb(id: string): Promise<boolean> {
  const all = readJson<BlogPost[]>(BLOGS_FILE, DEFAULT_BLOG_POSTS);
  const filtered = all.filter((p) => p.id !== id);
  writeJson(BLOGS_FILE, filtered);

  const pool = getDbPool();
  if (pool) {
    try {
      await pool.query("DELETE FROM blogs WHERE id = $1", [id]);
    } catch (dbErr) {
      rethrowIfDatabaseRequired(dbErr);}
  }
  return filtered.length !== all.length;
}

export async function getBlogCategoriesFromDb(): Promise<BlogCategory[]> {
  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query("SELECT * FROM blog_categories ORDER BY sort_order ASC, name ASC");
      if (res.rows.length > 0) {
        return res.rows.map((r) => ({
          id: String(r.id),
          slug: String(r.slug),
          name: String(r.name),
          sortOrder: Number(r.sort_order) || 0,
        }));
      }
    } catch (dbErr) {
      rethrowIfDatabaseRequired(dbErr);}
  }
  return readJson<BlogCategory[]>(BLOG_CATS_FILE, DEFAULT_BLOG_CATEGORIES);
}

export async function addBlogCategoryToDb(name: string): Promise<BlogCategory> {
  const clean = name.trim();
  const cat: BlogCategory = {
    id: `bcat-${Date.now()}`,
    slug: clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    name: clean,
    sortOrder: 99,
  };
  const list = readJson<BlogCategory[]>(BLOG_CATS_FILE, DEFAULT_BLOG_CATEGORIES);
  list.push(cat);
  writeJson(BLOG_CATS_FILE, list);

  const pool = getDbPool();
  if (pool) {
    try {
      await pool.query(
        "INSERT INTO blog_categories (id, slug, name, sort_order) VALUES ($1, $2, $3, $4) ON CONFLICT (slug) DO NOTHING",
        [cat.id, cat.slug, cat.name, cat.sortOrder]
      );
    } catch (dbErr) {
      rethrowIfDatabaseRequired(dbErr);}
  }
  return cat;
}

export async function deleteBlogCategoryFromDb(id: string): Promise<boolean> {
  const list = readJson<BlogCategory[]>(BLOG_CATS_FILE, DEFAULT_BLOG_CATEGORIES);
  const filtered = list.filter((c) => c.id !== id);
  writeJson(BLOG_CATS_FILE, filtered);
  const pool = getDbPool();
  if (pool) {
    try {
      await pool.query("DELETE FROM blog_categories WHERE id = $1", [id]);
    } catch (dbErr) {
      rethrowIfDatabaseRequired(dbErr);}
  }
  return filtered.length !== list.length;
}

