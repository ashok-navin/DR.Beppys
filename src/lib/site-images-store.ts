import fs from "fs";
import path from "path";
import { getDbPool } from "./db";
import { rethrowIfDatabaseRequired, jsonWritesAllowed } from "./data-mode";
import { log } from "./logger";

export const DEFAULT_SITE_IMAGES: Record<string, string> = {
  home_hero_desktop: "/images/drbeepys/hero-desktop.jpg",
  home_hero_mobile_1: "/images/drbeepys/prod-dual-tooth-comb.jpg",
  home_hero_mobile_2: "/images/drbeepys/prod-bamboo-comb.jpg",
  home_hero_mobile_3: "/images/drbeepys/prod-scalp-massager.jpg",
  home_brand_promise: "/images/drbeepys/brand-story-banner.jpg",
  home_lifestyle_family: "/images/drbeepys/lifestyle-craft.jpg",
  home_community_bg: "/images/drbeepys/community-bg.jpg",
  story_hero_slide_1: "/images/drbeepys/hero-desktop.jpg",
  story_promise_banner: "/images/drbeepys/brand-story-banner.jpg",
  shop_hero_slide_1: "/images/drbeepys/hero-desktop.jpg",
  category_header_banner: "/images/drbeepys/cat-daily-essentials.jpg",
  contact_hero_slide_1: "/images/drbeepys/brand-story-banner.jpg",
  login_card_image: "/images/drbeepys/prod-bamboo-comb.jpg",
  login_bg_banner: "/images/drbeepys/hero-desktop.jpg",
};

const IMAGES_FILE = path.join(process.cwd(), "src", "data", "site-images.json");

export function getSiteImagesFromFile(): Record<string, string> {
  try {
    if (fs.existsSync(IMAGES_FILE)) {
      const raw = fs.readFileSync(IMAGES_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_SITE_IMAGES, ...parsed };
    }
  } catch (err) {
    log.error("site-images-store", err, { message: "Error reading site-images.json" });
  }
  return { ...DEFAULT_SITE_IMAGES };
}

export function saveSiteImagesToFile(data: Record<string, string>): void {
  if (!jsonWritesAllowed()) return;
  try {
    const dir = path.dirname(IMAGES_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(IMAGES_FILE, JSON.stringify(data, null, 2), "utf-8");
  } catch (err) {
    log.error("site-images-store", err, { message: "Error writing site-images.json" });
  }
}

export async function getSiteImagesFromDb(): Promise<Record<string, string>> {
  const fileData = getSiteImagesFromFile();
  try {
    const pool = getDbPool();
    if (pool) {

      const res = await pool.query("SELECT image_key, url FROM site_images");
      if (res && res.rows && res.rows.length > 0) {
        const dbData: Record<string, string> = {};
        for (const row of res.rows) {
          if (row.image_key && row.url) {
            dbData[row.image_key] = row.url;
          }
        }
        return { ...fileData, ...dbData };
      }
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("site-images-store", err.message, { message: "site-images getSiteImagesFromDb error" });
  }
  return fileData;
}

export async function updateSiteImagesInDb(updates: Record<string, string>): Promise<Record<string, string>> {
  const current = await getSiteImagesFromDb();
  const merged = { ...current, ...updates };

  // Always update JSON file
  saveSiteImagesToFile(merged);

  try {
    const pool = getDbPool();
    if (pool) {

      for (const [key, url] of Object.entries(updates)) {
        if (!key || typeof url !== "string") continue;
        await pool.query(
          `INSERT INTO site_images (image_key, url, updated_at)
           VALUES ($1, $2, CURRENT_TIMESTAMP)
           ON CONFLICT (image_key)
           DO UPDATE SET url = EXCLUDED.url, updated_at = CURRENT_TIMESTAMP`,
          [key, url]
        );
      }
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("site-images-store", err.message, { message: "site-images updateSiteImagesInDb error" });
  }

  return merged;
}
