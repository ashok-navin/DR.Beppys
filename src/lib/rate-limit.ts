import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDbPool } from "./db";
import { log } from "./logger";

/** Small in-memory sliding-window limiter (per server process). Used without a database, or as a fallback. */
const buckets = new Map<string, number[]>();

/**
 * Best-effort client IP.
 *  1. `X-Real-IP` (set by the reverse proxy; the proxy MUST overwrite any client-supplied value).
 *  2. `X-Forwarded-For`: proxies APPEND the address they saw, so the right-most entry is the only one a
 *     client cannot forge. With several trusted proxies in front (e.g. CDN + Apache), set TRUST_PROXY to
 *     the number of hops; the entry that many places from the right is used.
 *  3. "local" (direct connection / development).
 */
export function clientIp(req: NextRequest): string {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;

  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length) {
      const hops = Math.max(1, parseInt(process.env.TRUST_PROXY || "1", 10) || 1);
      return parts[Math.max(0, parts.length - hops)];
    }
  }
  return "local";
}

/** Bucket key; long extra keys (e.g. an email) are hashed so the key fits rate_limit_hits.bucket (200 chars). */
function bucketKey(req: NextRequest, name: string, extraKey: string): string {
  const key = `${name}:${clientIp(req)}:${extraKey}`;
  if (key.length <= 200) return key;
  const digest = crypto.createHash("sha256").update(extraKey).digest("hex");
  return `${name}:${clientIp(req).slice(0, 100)}:${digest}`;
}

function tooMany(retryAfterSeconds: number): NextResponse {
  const retryAfter = Math.max(1, Math.ceil(retryAfterSeconds));
  return NextResponse.json(
    { success: false, error: `Too many attempts. Please try again in ${Math.ceil(retryAfter / 60)} minute(s).` },
    { status: 429, headers: { "Retry-After": String(retryAfter) } }
  );
}

function memoryLimit(key: string, max: number, windowMs: number): NextResponse | null {
  const now = Date.now();
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);

  if (hits.length >= max) {
    buckets.set(key, hits);
    return tooMany((windowMs - (now - hits[0])) / 1000);
  }

  hits.push(now);
  buckets.set(key, hits);

  // Opportunistic cleanup so the map cannot grow forever
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) {
      if (v.every((t) => now - t > windowMs)) buckets.delete(k);
    }
  }
  return null;
}

/**
 * In-memory limiter (per server process). Prefer `rateLimitAsync`, which is shared across processes
 * when a database is configured.
 * Usage: const limited = rateLimit(req, "admin-login", 5, 15 * 60_000); if (limited) return limited;
 */
export function rateLimit(
  req: NextRequest,
  name: string,
  max: number,
  windowMs: number,
  extraKey = ""
): NextResponse | null {
  return memoryLimit(bucketKey(req, name, extraKey), max, windowMs);
}

/**
 * Returns a 429 response when the caller made `max` or more calls to `name` within `windowMs`, otherwise null.
 * With a database configured the hits are counted in `rate_limit_hits` (shared by all server processes and
 * survives restarts); without one, or if the query fails, it falls back to the in-memory limiter.
 * Usage: const limited = await rateLimitAsync(req, "admin-login", 5, 15 * 60_000); if (limited) return limited;
 */
export async function rateLimitAsync(
  req: NextRequest,
  name: string,
  max: number,
  windowMs: number,
  extraKey = ""
): Promise<NextResponse | null> {
  const key = bucketKey(req, name, extraKey);
  const pool = getDbPool();
  if (!pool) return memoryLimit(key, max, windowMs);

  try {
    // One round trip: count recent hits, record this hit only when it is allowed (blocked attempts do not
    // extend the lockout, matching the in-memory behaviour), and report how old the oldest hit is.
    const res = await pool.query<{ n: number; age_ms: number | null }>(
      `WITH recent AS (
         SELECT COUNT(*)::int AS n, MIN(hit_at) AS oldest
           FROM rate_limit_hits
          WHERE bucket = $1 AND hit_at > NOW() - make_interval(secs => $2::double precision)
       ), ins AS (
         INSERT INTO rate_limit_hits (bucket) SELECT $1 FROM recent WHERE recent.n < $3 RETURNING 1
       )
       SELECT n, (EXTRACT(EPOCH FROM (NOW() - oldest)) * 1000)::float8 AS age_ms FROM recent`,
      [key, windowMs / 1000, max]
    );

    // ~1% of calls: drop rows older than a day (no window in this app is longer than an hour)
    if (Math.random() < 0.01) {
      pool.query("DELETE FROM rate_limit_hits WHERE hit_at < NOW() - INTERVAL '1 day'").catch((err) => {
        log.error("rate-limit", err instanceof Error ? err.message : err, { message: "[rate-limit] cleanup failed" });
      });
    }

    const row = res.rows[0];
    const count = Number(row?.n ?? 0);
    if (count >= max) {
      const age = Number(row?.age_ms ?? 0);
      return tooMany((windowMs - age) / 1000);
    }
    return null;
  } catch (err) {
    log.error("rate-limit", err instanceof Error ? err.message : err, { message: "[rate-limit] database limiter failed, using in-memory fallback" });
    return memoryLimit(key, max, windowMs);
  }
}

/** Clears the counter for a key after a successful action (e.g. successful login), in memory and in the database. */
export function resetRateLimit(req: NextRequest, name: string, extraKey = ""): void {
  const key = bucketKey(req, name, extraKey);
  buckets.delete(key);
  const pool = getDbPool();
  if (pool) {
    pool.query("DELETE FROM rate_limit_hits WHERE bucket = $1", [key]).catch((err) => {
      log.error("rate-limit", err instanceof Error ? err.message : err, { message: "[rate-limit] reset failed" });
    });
  }
}
