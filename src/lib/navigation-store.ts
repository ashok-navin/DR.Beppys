import fs from "fs";
import path from "path";
import { NavItem } from "@/types";
import { getDbPool } from "./db";
import { jsonWritesAllowed, rethrowIfDatabaseRequired } from "./data-mode";

const DATA_FILE = path.join(process.cwd(), "src", "data", "navigation.json");

export const DEFAULT_NAV_ITEMS: NavItem[] = [
  { id: "nav-1", label: "Home", href: "/", hasDropdown: false, isVisible: true, sortOrder: 1 },
  { id: "nav-2", label: "Shop", href: "/shop", hasDropdown: true, dropdownType: "megamenu", isVisible: true, sortOrder: 2 },
  { id: "nav-3", label: "Marketing", href: "/blog", hasDropdown: true, dropdownType: "blog", isVisible: true, sortOrder: 3 },
  { id: "nav-4", label: "About Us", href: "/about", hasDropdown: false, isVisible: true, sortOrder: 4 },
  { id: "nav-5", label: "Wholesale", href: "/wholesale", hasDropdown: false, isVisible: true, sortOrder: 5 },
  { id: "nav-6", label: "Contact", href: "/contact", hasDropdown: false, isVisible: true, sortOrder: 6 },
];

export async function getNavItemsFromDb(): Promise<NavItem[]> {
  const pool = getDbPool();
  if (pool) {
    try {

      const res = await pool.query("SELECT * FROM navigation_settings ORDER BY sort_order ASC");
      if (res.rows.length > 0) {
        return res.rows.map((r) => ({
          id: String(r.id),
          label: String(r.label),
          href: String(r.href),
          hasDropdown: Boolean(r.has_dropdown),
          dropdownType: r.dropdown_type || undefined,
          isVisible: r.is_visible !== false,
          sortOrder: Number(r.sort_order) || 0,
        }));
      }
    } catch (dbErr) {
      rethrowIfDatabaseRequired(dbErr);}
  }

  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, "utf-8") || "[]");
    }
  } catch {}
  return DEFAULT_NAV_ITEMS;
}

export async function saveNavItemsToDb(items: NavItem[]): Promise<NavItem[]> {
  if (jsonWritesAllowed()) {
    try {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
      fs.writeFileSync(DATA_FILE, JSON.stringify(items, null, 2), "utf-8");
    } catch {}
  }

  const pool = getDbPool();
  if (pool) {
    try {
      await pool.query("DELETE FROM navigation_settings");
      for (const item of items) {
        await pool.query(
          `INSERT INTO navigation_settings (id, label, href, has_dropdown, dropdown_type, is_visible, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            item.id,
            item.label,
            item.href,
            item.hasDropdown,
            item.dropdownType || null,
            item.isVisible,
            item.sortOrder,
          ]
        );
      }
    } catch (dbErr) {
      rethrowIfDatabaseRequired(dbErr);}
  }
  return items;
}

