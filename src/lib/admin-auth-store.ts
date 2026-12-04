import fs from "fs";
import crypto from "crypto";
import path from "path";
import { getDbPool } from "./db";
import { hashPassword, verifyPassword, needsRehash } from "./password";
import { rethrowIfDatabaseRequired, jsonWritesAllowed } from "./data-mode";
import { log } from "./logger";

export interface AdminCredentials {
  email: string;
  password: string;
  updatedAt: string;
}

const CREDENTIALS_FILE = path.join(process.cwd(), "src", "data", "admin-credentials.json");

// First-run only (no credentials file / DB row yet): a random one-time password is generated
// and printed to the server console. It is stored hashed; change it from Admin > Settings.
function buildDefaultCredentials(): AdminCredentials {
  const tempPassword = crypto.randomBytes(9).toString("base64url");
  console.warn(
    `[admin-auth] No admin credentials found. Created admin@drbeepys.com with temporary password: ${tempPassword}`
  );
  return {
    email: "admin@drbeepys.com",
    password: hashPassword(tempPassword),
    updatedAt: new Date().toISOString(),
  };
}

function ensureDirExists(filePath: string) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function getCredentialsFromFile(): AdminCredentials {
  try {
    if (!fs.existsSync(CREDENTIALS_FILE)) {
      ensureDirExists(CREDENTIALS_FILE);
      const created = buildDefaultCredentials();
      fs.writeFileSync(CREDENTIALS_FILE, JSON.stringify(created, null, 2), "utf-8");
      return created;
    }
    const raw = fs.readFileSync(CREDENTIALS_FILE, "utf-8");
    const data = JSON.parse(raw);
    if (!data.email || !data.password) {
      const created = buildDefaultCredentials();
      fs.writeFileSync(CREDENTIALS_FILE, JSON.stringify(created, null, 2), "utf-8");
      return created;
    }
    return {
      email: data.email,
      password: data.password,
      updatedAt: data.updatedAt || new Date().toISOString(),
    };
  } catch (err) {
    log.error("admin-auth-store", err, { message: "admin-auth-store getCredentialsFromFile error" });
    // Never fall back to a known password: an unusable hash locks the account until fixed
    return { email: "admin@drbeepys.com", password: "scrypt$invalid$invalid", updatedAt: new Date().toISOString() };
  }
}

function saveCredentialsToFile(creds: AdminCredentials): boolean {
  if (!jsonWritesAllowed()) return true; // database is the store; nothing to write locally
  try {
    ensureDirExists(CREDENTIALS_FILE);
    fs.writeFileSync(CREDENTIALS_FILE, JSON.stringify(creds, null, 2), "utf-8");
    return true;
  } catch (err) {
    log.error("admin-auth-store", err, { message: "admin-auth-store saveCredentialsToFile error" });
    return false;
  }
}

export async function getAdminCredentialsFromDb(): Promise<AdminCredentials> {
  const fallback = getCredentialsFromFile();
  try {
    const pool = getDbPool();
    if (pool) {

      const res = await pool.query("SELECT email, password, updated_at FROM admin_credentials ORDER BY id ASC LIMIT 1");
      if (res.rows.length > 0) {
        return {
          email: res.rows[0].email,
          password: res.rows[0].password,
          updatedAt: res.rows[0].updated_at ? new Date(res.rows[0].updated_at).toISOString() : new Date().toISOString(),
        };
      }

      // If empty in DB, insert default or file fallback
      await pool.query(
        "INSERT INTO admin_credentials (email, password, updated_at) VALUES ($1, $2, NOW())",
        [fallback.email, fallback.password]
      );
      return fallback;
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("admin-auth-store", err.message, { message: "admin-auth-store getAdminCredentialsFromDb error" });
  }

  return fallback;
}

export async function updateAdminCredentialsInDb(
  newEmail: string,
  newPassword?: string
): Promise<{ success: boolean; email: string }> {
  const current = await getAdminCredentialsFromDb();
  const updatedEmail = newEmail.trim().toLowerCase();
  const updatedPassword = newPassword && newPassword.trim() ? hashPassword(newPassword.trim()) : current.password;
  const now = new Date().toISOString();

  const updatedCreds: AdminCredentials = {
    email: updatedEmail,
    password: updatedPassword,
    updatedAt: now,
  };

  // 1. Update file store
  saveCredentialsToFile(updatedCreds);

  // 2. Update PostgreSQL database
  try {
    const pool = getDbPool();
    if (pool) {

      const check = await pool.query("SELECT id FROM admin_credentials ORDER BY id ASC LIMIT 1");
      if (check.rows.length > 0) {
        await pool.query(
          "UPDATE admin_credentials SET email = $1, password = $2, updated_at = NOW() WHERE id = $3",
          [updatedEmail, updatedPassword, check.rows[0].id]
        );
      } else {
        await pool.query(
          "INSERT INTO admin_credentials (email, password, updated_at) VALUES ($1, $2, NOW())",
          [updatedEmail, updatedPassword]
        );
      }
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("admin-auth-store", err.message, { message: "admin-auth-store updateAdminCredentialsInDb error" });
  }

  return { success: true, email: updatedEmail };
}

export async function verifyAdminLoginInDb(email: string, password: string): Promise<boolean> {
  const creds = await getAdminCredentialsFromDb();
  if (!email || !password) return false;

  const inputEmail = email.trim().toLowerCase();
  const storeEmail = creds.email.trim().toLowerCase();

  const ok = inputEmail === storeEmail && verifyPassword(password, creds.password);

  // Upgrade a legacy plain-text password to a salted hash on first successful login
  if (ok && needsRehash(creds.password)) {
    try {
      await updateAdminCredentialsInDb(creds.email, password);
    } catch (err: any) {
      log.error("admin-auth-store", err.message, { message: "admin-auth-store rehash error" });
    }
  }
  return ok;
}
