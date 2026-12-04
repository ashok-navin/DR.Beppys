import fs from "fs";
import path from "path";
import { StaticPage } from "@/types";
import { getDbPool } from "./db";
import { rethrowIfDatabaseRequired, jsonWritesAllowed } from "./data-mode";
import { log } from "./logger";

const PAGES_FILE = path.join(process.cwd(), "src", "data", "static-pages.json");

const DEFAULT_PAGES: StaticPage[] = [
  {
    id: "page-faq",
    slug: "faq",
    title: "Frequently Asked Questions",
    content: "Find quick answers about our products, orders, and wholesale enquiries.",
    faqs: [
      {
        question: "What materials are used in the Daily Eco Essentials combs?",
        answer:
          "Our Dual Tooth Comb, Detangle Comb, Pin Tail Comb, and Wooden Scalp Massager are made of Pure Neem wood, and our Bamboo Hair Comb is crafted from Bamboo.",
      },
      {
        question: "Are the introductory offers valid across all listed combs?",
        answer:
          "Active introductory offers are displayed directly on each product page and managed through our store catalogue.",
      },
      {
        question: "How can I submit a wholesale or export enquiry?",
        answer:
          "Please visit our Wholesale & Export Enquiry page to share your company details, country, product interest, and estimated order quantity.",
      },
      {
        question: "How do I track or modify my order?",
        answer:
          "Sign in to My Account to review your order history and current status, or reach out through our Contact Us page.",
      },
    ],
    metaTitle: "FAQ | Dr Beppy's",
    metaDescription: "Frequently asked questions about Dr Beppy's products, ordering, and enquiries.",
    updatedAt: "2026-11-30T09:00:00.000Z",
  },
  {
    id: "page-terms",
    slug: "terms",
    title: "Terms & Conditions",
    content:
      "Placeholder Notice: These Terms & Conditions are a configurable template pending final legal review and approval by Dr Beppy's.\n\n1. Use of Website: By accessing this website, you agree to provide accurate contact and delivery information when placing orders.\n2. Pricing & Availability: Product prices, introductory offers, and stock availability are managed dynamically and confirmed at checkout.\n3. Orders & Payment: Payments are processed securely through authorized payment partners.\n\nThis document can be edited anytime from Admin > Pages & Policies.",
    metaTitle: "Terms & Conditions | Dr Beppy's",
    metaDescription: "Terms and conditions for using Dr Beppy's online storefront.",
    updatedAt: "2026-11-30T09:00:00.000Z",
  },
  {
    id: "page-privacy",
    slug: "privacy",
    title: "Privacy Policy",
    content:
      "Placeholder Notice: This Privacy Policy is a configurable template pending final legal approval by Dr Beppy's.\n\n1. Information We Collect: We collect only the contact, shipping, and order details necessary to fulfil your purchases and respond to enquiries.\n2. Communication Preferences: Marketing updates are sent only with your consent, and you may opt out at any time.\n3. Payment Security: Payment details are handled directly by our payment gateway partner; we never store raw card details.\n\nThis document can be edited anytime from Admin > Pages & Policies.",
    metaTitle: "Privacy Policy | Dr Beppy's",
    metaDescription: "Privacy policy for Dr Beppy's customers and visitors.",
    updatedAt: "2026-11-30T09:00:00.000Z",
  },
  {
    id: "page-shipping",
    slug: "shipping",
    title: "Shipping & Returns Policy",
    content:
      "Placeholder Notice: Shipping timelines, courier partners, and return windows are pending final client confirmation and can be updated directly from Admin > Pages & Policies.\n\n• Shipping Rates: Calculated dynamically at checkout based on active store shipping tiers.\n• Dispatch & Delivery: Orders are packed carefully and dispatched via our logistics partners.\n• Returns & Refunds: Return eligibility, inspection windows, and refund timelines will be published upon final policy confirmation.",
    metaTitle: "Shipping & Returns | Dr Beppy's",
    metaDescription: "Shipping, delivery, and returns policy information for Dr Beppy's.",
    updatedAt: "2026-11-30T09:00:00.000Z",
  },
];

function readPagesFile(): StaticPage[] {
  try {
    if (!fs.existsSync(PAGES_FILE)) {
      fs.mkdirSync(path.dirname(PAGES_FILE), { recursive: true });
      fs.writeFileSync(PAGES_FILE, JSON.stringify(DEFAULT_PAGES, null, 2), "utf-8");
      return DEFAULT_PAGES;
    }
    return JSON.parse(fs.readFileSync(PAGES_FILE, "utf-8") || "[]");
  } catch {
    return DEFAULT_PAGES;
  }
}

function writePagesFile(pages: StaticPage[]): void {
  if (!jsonWritesAllowed()) return;
  try {
    fs.mkdirSync(path.dirname(PAGES_FILE), { recursive: true });
    fs.writeFileSync(PAGES_FILE, JSON.stringify(pages, null, 2), "utf-8");
  } catch {}
}

export async function getStaticPagesFromDb(): Promise<StaticPage[]> {
  const pool = getDbPool();
  if (pool) {
    try {
      const res = await pool.query("SELECT * FROM static_pages ORDER BY id ASC");
      if (res.rows.length > 0) {
        return res.rows.map((r) => ({
          id: String(r.id),
          slug: String(r.slug),
          title: String(r.title),
          content: r.content || "",
          faqs: Array.isArray(r.faqs) ? r.faqs : [],
          metaTitle: r.meta_title || r.title,
          metaDescription: r.meta_description || "",
          updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
        }));
      }
    } catch (dbErr) {
      rethrowIfDatabaseRequired(dbErr);}
  }
  return readPagesFile();
}

export async function getStaticPageBySlugFromDb(slug: string): Promise<StaticPage | null> {
  const clean = decodeURIComponent(slug).toLowerCase().trim();
  const pages = await getStaticPagesFromDb();
  return pages.find((p) => p.slug.toLowerCase() === clean) || DEFAULT_PAGES.find((p) => p.slug === clean) || null;
}

export async function updateStaticPageInDb(slug: string, updates: Partial<StaticPage>): Promise<StaticPage | null> {
  const pages = readPagesFile();
  const idx = pages.findIndex((p) => p.slug === slug);
  const base = idx >= 0 ? pages[idx] : DEFAULT_PAGES.find((p) => p.slug === slug);
  if (!base) return null;

  const updated: StaticPage = {
    ...base,
    ...updates,
    slug: base.slug,
    updatedAt: new Date().toISOString(),
  };

  if (idx >= 0) pages[idx] = updated;
  else pages.push(updated);
  writePagesFile(pages);

  const pool = getDbPool();
  if (pool) {
    try {
      await pool.query(
        `INSERT INTO static_pages (id, slug, title, content, faqs, meta_title, meta_description, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
         ON CONFLICT (slug) DO UPDATE SET
           title = EXCLUDED.title,
           content = EXCLUDED.content,
           faqs = EXCLUDED.faqs,
           meta_title = EXCLUDED.meta_title,
           meta_description = EXCLUDED.meta_description,
           updated_at = CURRENT_TIMESTAMP`,
        [
          updated.id,
          updated.slug,
          updated.title,
          updated.content,
          JSON.stringify(updated.faqs || []),
          updated.metaTitle || updated.title,
          updated.metaDescription || "",
        ]
      );
    } catch (err: any) {
      rethrowIfDatabaseRequired(err);
      log.error("pages-store", err.message, { message: "updateStaticPageInDb error" });
    }
  }
  return updated;
}

