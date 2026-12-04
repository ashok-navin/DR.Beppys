import fs from "fs";
import path from "path";
import crypto from "crypto";
import { getDbPool } from "./db";
import { jsonWritesAllowed } from "./data-mode";
import { log } from "./logger";

/**
 * One-time password reset tokens. Only a SHA-256 hash of the token is stored.
 * Stored in PostgreSQL (table password_resets) when a database is configured;
 * otherwise in src/data/password-resets.json for local development.
 */
const FILE = path.join(process.cwd(), "src", "data", "password-resets.json");
const TTL_MS = 60 * 60 * 1000; // 1 hour

interface ResetEntry {
  tokenHash: string;
  customerId: string;
  email: string;
  expiresAt: number;
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/* ---------- JSON (local development only) ---------- */
function load(): ResetEntry[] {
  try {
    if (!fs.existsSync(FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(FILE, "utf-8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function save(entries: ResetEntry[]): void {
  if (!jsonWritesAllowed()) return;
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(entries, null, 2), "utf-8");
  } catch (err: any) {
    log.error("password-resets", err.message, { message: "password-resets save error" });
  }
}

/** Creates a token for a customer (replacing any earlier one) and returns the raw token for the email link. */
export async function createPasswordReset(customerId: string, email: string): Promise<string> {
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const expiresAt = Date.now() + TTL_MS;

  const pool = getDbPool();
  if (pool) {
    await pool.query("DELETE FROM password_resets WHERE customer_id = $1 OR expires_at < NOW()", [customerId]);
    await pool.query(
      "INSERT INTO password_resets (token_hash, customer_id, email, expires_at) VALUES ($1, $2, $3, $4)",
      [tokenHash, customerId, email, new Date(expiresAt)]
    );
    return token;
  }

  const now = Date.now();
  const entries = load().filter((e) => e.expiresAt > now && e.customerId !== customerId);
  entries.push({ tokenHash, customerId, email, expiresAt });
  save(entries);
  return token;
}

/** Validates a token and removes it (single use). Returns the entry, or null if invalid/expired. */
export async function consumePasswordReset(token: string): Promise<{ customerId: string; email: string } | null> {
  if (!token || typeof token !== "string") return null;
  const hash = hashToken(token);

  const pool = getDbPool();
  if (pool) {
    // Atomic single use: the row is deleted and returned in one statement
    const res = await pool.query(
      "DELETE FROM password_resets WHERE token_hash = $1 AND expires_at > NOW() RETURNING customer_id, email",
      [hash]
    );
    if (res.rows.length === 0) return null;
    return { customerId: res.rows[0].customer_id, email: res.rows[0].email };
  }

  const now = Date.now();
  const entries = load();
  const match = entries.find((e) => e.tokenHash === hash && e.expiresAt > now);
  if (!match) return null;
  save(entries.filter((e) => e.tokenHash !== hash && e.expiresAt > now));
  return { customerId: match.customerId, email: match.email };
}

/** Checks a token without consuming it (used to show the reset form). */
export async function isPasswordResetValid(token: string): Promise<boolean> {
  if (!token) return false;
  const hash = hashToken(token);

  const pool = getDbPool();
  if (pool) {
    const res = await pool.query("SELECT 1 FROM password_resets WHERE token_hash = $1 AND expires_at > NOW()", [hash]);
    return res.rows.length > 0;
  }

  const now = Date.now();
  return load().some((e) => e.tokenHash === hash && e.expiresAt > now);
}
