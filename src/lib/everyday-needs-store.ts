import fs from "fs";
import path from "path";
import { getDbPool } from "./db";
import { rethrowIfDatabaseRequired, jsonWritesAllowed } from "./data-mode";
import { log } from "./logger";

export interface EverydayNeedItem {
  id: string;
  title: string;
  subtitle?: string;
  image: string;
  iconName: string;
  href: string;
  productId?: string;
}

export interface EverydayNeedsData {
  sectionHeading: string;
  sectionSubtitle: string;
  items: EverydayNeedItem[];
}

const DATA_FILE = path.join(process.cwd(), "src", "data", "everyday-needs.json");

// Mirrors the Dr Beppy's seed in src/data/everyday-needs.json
const DEFAULT_DATA: EverydayNeedsData = {
  "sectionHeading": "Shop by Your Everyday Needs",
  "sectionSubtitle": "Natural hair care, crafts, oudh, and sacred rituals tailored for daily mindful living.",
  "items": [
    {
      "id": "need_1",
      "title": "Daily Eco Essentials",
      "subtitle": "Pure neem wood & bamboo hair care",
      "image": "/images/drbeepys/cat-daily-essentials.jpg",
      "iconName": "leaf",
      "href": "/category/daily-eco-essentials"
    },
    {
      "id": "need_2",
      "title": "Oudh & Perfumes",
      "subtitle": "Artisanal natural fragrances",
      "image": "atelier:oudh-perfumes",
      "iconName": "sparkles",
      "href": "/category/oudh-perfumes"
    },
    {
      "id": "need_3",
      "title": "8 Herbs Thailam",
      "subtitle": "Traditional herbal care",
      "image": "atelier:8-herbs-thailam",
      "iconName": "droplet",
      "href": "/category/8-herbs-thailam"
    },
    {
      "id": "need_4",
      "title": "Divine & Incense",
      "subtitle": "Sacred home rituals & aromatics",
      "image": "atelier:home-incense-needs",
      "iconName": "flame",
      "href": "/category/home-incense-needs"
    },
    {
      "id": "need_5",
      "title": "Wooden & Bamboo Crafts",
      "subtitle": "Sustainable handcrafted living",
      "image": "/images/drbeepys/cat-bamboo-crafts.jpg",
      "iconName": "home",
      "href": "/category/bamboo-crafts"
    }
  ]
};

export async function getEverydayNeedsFromDb(): Promise<EverydayNeedsData> {
  const fallback = getEverydayNeeds();
  let sectionHeading = fallback.sectionHeading || "Shop by Your Everyday Needs";
  let sectionSubtitle =
    fallback.sectionSubtitle ||
    "Find the right essentials for every day.";

  try {
    const pool = getDbPool();
    if (pool) {
      // 1. Read section heading & subtitle
      try {
        const headerRes = await pool.query(
          "SELECT section_heading, section_subtitle FROM everyday_needs_settings WHERE id = 1"
        );
        if (headerRes.rows.length > 0) {
          sectionHeading = headerRes.rows[0].section_heading || sectionHeading;
          sectionSubtitle = headerRes.rows[0].section_subtitle || sectionSubtitle;
        }
      } catch (hErr: any) {
        log.error("everyday-needs-store", hErr.message, { message: "everyday-needs-store header read error" });
      }

      // 2. Read items from everyday_needs table
      const res = await pool.query("SELECT * FROM everyday_needs ORDER BY sort_order ASC, created_at ASC");
      if (res.rows.length > 0) {
        const items: EverydayNeedItem[] = res.rows.map((row) => ({
          id: String(row.id),
          title: row.title,
          subtitle: row.subtitle || "",
          image: row.image,
          iconName: row.icon_name || "leaf",
          href: row.href,
        }));
        return {
          sectionHeading,
          sectionSubtitle,
          items,
        };
      }
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("everyday-needs-store", err.message, { message: "everyday-needs-store getEverydayNeedsFromDb error" });
  }

  return {
    ...fallback,
    sectionHeading,
    sectionSubtitle,
  };
}

export async function saveEverydayNeedsToDb(data: EverydayNeedsData): Promise<boolean> {
  // Always update JSON file synchronously so local/offline fallback stays in sync
  saveEverydayNeeds(data);

  try {
    const pool = getDbPool();
    if (pool) {
      // 1. Upsert heading & subtitle in DB (one statement: parameters are not allowed in multi-statement queries)
      await pool.query(`
        INSERT INTO everyday_needs_settings (id, section_heading, section_subtitle, updated_at)
        VALUES (1, $1, $2, CURRENT_TIMESTAMP)
        ON CONFLICT (id) DO UPDATE SET
          section_heading = EXCLUDED.section_heading,
          section_subtitle = EXCLUDED.section_subtitle,
          updated_at = CURRENT_TIMESTAMP;
      `, [
        data.sectionHeading || "Shop by Your Everyday Needs",
        data.sectionSubtitle || "Find the right essentials for every day.",
      ]);

      // 2. Upsert items
      if (Array.isArray(data.items)) {
        let order = 1;
        for (const item of data.items) {
          await pool.query(
            `INSERT INTO everyday_needs (id, title, subtitle, image, icon_name, href, sort_order, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
             ON CONFLICT (id) DO UPDATE SET
               title = EXCLUDED.title,
               subtitle = EXCLUDED.subtitle,
               image = EXCLUDED.image,
               icon_name = EXCLUDED.icon_name,
               href = EXCLUDED.href,
               sort_order = EXCLUDED.sort_order,
               updated_at = CURRENT_TIMESTAMP`,
            [item.id, item.title, item.subtitle || null, item.image, item.iconName || "leaf", item.href, order++]
          );
        }
      }
      return true;
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("everyday-needs-store", err.message, { message: "everyday-needs-store saveEverydayNeedsToDb error" });
  }

  return true;
}

// ================= Legacy File Helpers (Fallback Only) =================
export function getEverydayNeeds(): EverydayNeedsData {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      return DEFAULT_DATA;
    }
    const raw = fs.readFileSync(DATA_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return {
      sectionHeading: parsed.sectionHeading || DEFAULT_DATA.sectionHeading,
      sectionSubtitle: parsed.sectionSubtitle || DEFAULT_DATA.sectionSubtitle,
      items: Array.isArray(parsed.items) && parsed.items.length > 0 ? parsed.items : DEFAULT_DATA.items,
    };
  } catch (error) {
    log.error("everyday-needs-store", error, { message: "Failed to read everyday-needs.json" });
    return DEFAULT_DATA;
  }
}

export function saveEverydayNeeds(data: EverydayNeedsData): boolean {
  if (!jsonWritesAllowed()) return true; // database is the store; nothing to write locally
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf-8");
    return true;
  } catch (error) {
    log.error("everyday-needs-store", error, { message: "Failed to save everyday-needs.json" });
    return false;
  }
}
