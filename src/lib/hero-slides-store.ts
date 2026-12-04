import { getDbPool } from "./db";
import { MAX_SLIDES, type HeroSlide, type SlideInput } from "./hero-slide-rules";

/** Home hero slides. PostgreSQL only (schema: db/migrations/008); without a database there are none. */

type Row = Record<string, any>;
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : undefined);

function mapRow(r: Row): HeroSlide {
  return {
    id: Number(r.id),
    desktopImage: r.desktop_image,
    desktopWidth: Number(r.desktop_width),
    desktopHeight: Number(r.desktop_height),
    mobileImage: r.mobile_image || undefined,
    mobileWidth: r.mobile_width ?? undefined,
    mobileHeight: r.mobile_height ?? undefined,
    altText: r.alt_text || "",
    eyebrow: r.eyebrow || undefined,
    heading: r.heading || undefined,
    subtitle: r.subtitle || undefined,
    ctaLabel: r.cta_label || undefined,
    ctaHref: r.cta_href || undefined,
    focalX: Number(r.focal_x),
    focalY: Number(r.focal_y),
    textTheme: r.text_theme === "dark" ? "dark" : "light",
    textPosition: r.text_position === "center" ? "center" : r.text_position === "right" ? "right" : "left",
    sortOrder: Number(r.sort_order),
    isActive: Boolean(r.is_active),
    startsAt: iso(r.starts_at),
    endsAt: iso(r.ends_at),
    updatedAt: iso(r.updated_at),
  };
}

const COLS = `desktop_image, desktop_width, desktop_height, mobile_image, mobile_width, mobile_height, alt_text, eyebrow, heading,
  subtitle, cta_label, cta_href, focal_x, focal_y, text_theme, text_position, is_active, starts_at, ends_at, updated_by`;
const values = (s: SlideInput, actor: string) => [
  s.desktopImage, s.desktopWidth, s.desktopHeight, s.mobileImage ?? null, s.mobileWidth ?? null, s.mobileHeight ?? null, s.altText,
  s.eyebrow ?? null, s.heading ?? null, s.subtitle ?? null, s.ctaLabel ?? null, s.ctaHref ?? null, s.focalX, s.focalY, s.textTheme,
  s.textPosition, s.isActive, s.startsAt ?? null, s.endsAt ?? null, actor,
];

function requireDb() {
  const pool = getDbPool();
  if (!pool) throw new Error("Hero slides need the database.");
  return pool;
}

export async function listHeroSlides(): Promise<HeroSlide[]> {
  const pool = getDbPool();
  if (!pool) return [];
  const res = await pool.query("SELECT * FROM hero_slides ORDER BY sort_order, id");
  return res.rows.map(mapRow);
}

/** Switched-on slides (the schedule is applied at render time, so cached lists stay correct). */
export async function getActiveHeroSlides(): Promise<HeroSlide[]> {
  const pool = getDbPool();
  if (!pool) return [];
  const res = await pool.query("SELECT * FROM hero_slides WHERE is_active ORDER BY sort_order, id LIMIT $1", [MAX_SLIDES]);
  return res.rows.map(mapRow);
}

export async function createHeroSlide(s: SlideInput, actor: string): Promise<HeroSlide> {
  const pool = requireDb();
  const count = await pool.query("SELECT COUNT(*)::int AS n FROM hero_slides");
  if (count.rows[0].n >= MAX_SLIDES) throw new Error(`At most ${MAX_SLIDES} slides. Remove one first.`);
  const placeholders = Array.from({ length: 20 }, (_, i) => `$${i + 1}`).join(", ");
  const res = await pool.query(
    `INSERT INTO hero_slides (${COLS}, sort_order) VALUES (${placeholders},
       COALESCE((SELECT MAX(sort_order) + 1 FROM hero_slides), 0)) RETURNING *`,
    values(s, actor)
  );
  return mapRow(res.rows[0]);
}

export async function updateHeroSlide(id: number, s: SlideInput, actor: string): Promise<HeroSlide | null> {
  const pool = requireDb();
  const sets = COLS.split(",").map((c, i) => `${c.trim()} = $${i + 2}`).join(", ");
  const res = await pool.query(`UPDATE hero_slides SET ${sets}, updated_at = now() WHERE id = $1 RETURNING *`, [id, ...values(s, actor)]);
  return res.rows[0] ? mapRow(res.rows[0]) : null;
}

export async function setHeroSlideActive(id: number, active: boolean, actor: string): Promise<boolean> {
  const res = await requireDb().query("UPDATE hero_slides SET is_active = $2, updated_by = $3, updated_at = now() WHERE id = $1", [id, active, actor]);
  return (res.rowCount || 0) > 0;
}

export async function deleteHeroSlide(id: number): Promise<boolean> {
  const res = await requireDb().query("DELETE FROM hero_slides WHERE id = $1", [id]);
  return (res.rowCount || 0) > 0;
}

/** Saves a new order; ids not listed keep their relative order after the listed ones. */
export async function reorderHeroSlides(ids: number[]): Promise<void> {
  const pool = requireDb();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (let i = 0; i < ids.length; i++) {
      await client.query("UPDATE hero_slides SET sort_order = $2, updated_at = now() WHERE id = $1", [ids[i], i]);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
