import { getDbPool } from "./db";
import { hashPassword, needsRehash, verifyPassword } from "./password";
import { AdminRole, normalizeRole } from "./permissions";
import { getAdminCredentialsFromDb, updateAdminCredentialsInDb, verifyAdminLoginInDb } from "./admin-auth-store";

/**
 * Admin users with roles (table admin_users, migration 004).
 * Without a database (local development) there is exactly one admin: the Owner stored in
 * src/data/admin-credentials.json via admin-auth-store.
 */

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  status: "Active" | "Disabled";
  lastLoginAt?: string;
  createdAt?: string;
}

function mapRow(r: any): AdminUser {
  return {
    id: String(r.id),
    name: r.name || "Admin",
    email: String(r.email).toLowerCase(),
    role: normalizeRole(r.role),
    status: r.status === "Disabled" ? "Disabled" : "Active",
    lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : undefined,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : undefined,
  };
}

/** Makes sure at least one Owner exists (first run creates one with a temporary password in the log). */
async function ensureOwner(): Promise<void> {
  const pool = getDbPool();
  if (!pool) return;
  const res = await pool.query("SELECT 1 FROM admin_users WHERE role = 'owner' AND status = 'Active' LIMIT 1");
  if (res.rows.length > 0) return;
  // Reuse the legacy single-admin record (created with a random temporary password if missing)
  const legacy = await getAdminCredentialsFromDb();
  await pool.query(
    `INSERT INTO admin_users (name, email, password, role, status)
     VALUES ('Owner', $1, $2, 'owner', 'Active')
     ON CONFLICT (email) DO UPDATE SET role = 'owner', status = 'Active'`,
    [legacy.email.toLowerCase(), legacy.password]
  );
}

export async function verifyAdminLogin(email: string, password: string): Promise<AdminUser | null> {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanEmail || !password) return null;

  const pool = getDbPool();
  if (!pool) {
    const ok = await verifyAdminLoginInDb(cleanEmail, password);
    if (!ok) return null;
    const creds = await getAdminCredentialsFromDb();
    return { id: "owner", name: "Owner", email: creds.email.toLowerCase(), role: "owner", status: "Active" };
  }

  await ensureOwner();
  const res = await pool.query("SELECT * FROM admin_users WHERE LOWER(email) = $1 LIMIT 1", [cleanEmail]);
  const row = res.rows[0];
  if (!row || row.status === "Disabled") return null;
  if (!verifyPassword(password, row.password)) return null;

  const updates: string[] = ["last_login_at = NOW()"];
  const values: unknown[] = [row.id];
  if (needsRehash(row.password)) {
    values.push(hashPassword(password));
    updates.push(`password = $${values.length}`);
  }
  await pool.query(`UPDATE admin_users SET ${updates.join(", ")} WHERE id = $1`, values);
  return mapRow({ ...row, last_login_at: new Date() });
}

export async function getAdminUserByEmail(email: string): Promise<AdminUser | null> {
  const pool = getDbPool();
  const clean = String(email || "").trim().toLowerCase();
  if (!pool) {
    const creds = await getAdminCredentialsFromDb();
    return creds.email.toLowerCase() === clean
      ? { id: "owner", name: "Owner", email: clean, role: "owner", status: "Active" }
      : null;
  }
  const res = await pool.query("SELECT * FROM admin_users WHERE LOWER(email) = $1 LIMIT 1", [clean]);
  return res.rows[0] ? mapRow(res.rows[0]) : null;
}

export async function listAdminUsers(): Promise<AdminUser[]> {
  const pool = getDbPool();
  if (!pool) {
    const creds = await getAdminCredentialsFromDb();
    return [{ id: "owner", name: "Owner", email: creds.email.toLowerCase(), role: "owner", status: "Active" }];
  }
  await ensureOwner();
  const res = await pool.query("SELECT * FROM admin_users ORDER BY created_at ASC, id ASC");
  return res.rows.map(mapRow);
}

function requireDb() {
  const pool = getDbPool();
  if (!pool) throw new Error("Managing multiple admin users needs the database (set DATABASE_URL).");
  return pool;
}

export async function createAdminUser(input: { name: string; email: string; role: AdminRole; password: string }): Promise<AdminUser> {
  const pool = requireDb();
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Please enter a valid email address.");
  if (!input.password || input.password.length < 10) throw new Error("The initial password must be at least 10 characters.");
  const exists = await pool.query("SELECT 1 FROM admin_users WHERE LOWER(email) = $1", [email]);
  if (exists.rows.length) throw new Error("An admin with this email already exists.");
  const res = await pool.query(
    `INSERT INTO admin_users (name, email, password, role, status) VALUES ($1, $2, $3, $4, 'Active') RETURNING *`,
    [input.name.trim() || "Admin", email, hashPassword(input.password), normalizeRole(input.role)]
  );
  return mapRow(res.rows[0]);
}

/** Updates name / role / status. The last active Owner can never be demoted or disabled. */
export async function updateAdminUser(
  id: string,
  updates: { name?: string; role?: AdminRole; status?: "Active" | "Disabled" }
): Promise<AdminUser> {
  const pool = requireDb();
  const current = await pool.query("SELECT * FROM admin_users WHERE id = $1", [id]);
  if (!current.rows[0]) throw new Error("Admin user not found.");
  const before = mapRow(current.rows[0]);

  const losingOwner =
    before.role === "owner" &&
    before.status === "Active" &&
    ((updates.role && normalizeRole(updates.role) !== "owner") || updates.status === "Disabled");
  if (losingOwner) {
    const owners = await pool.query("SELECT COUNT(*)::int AS n FROM admin_users WHERE role = 'owner' AND status = 'Active'");
    if (owners.rows[0].n <= 1) throw new Error("There must always be at least one active Owner.");
  }

  const res = await pool.query(
    `UPDATE admin_users SET
       name = COALESCE($2, name),
       role = COALESCE($3, role),
       status = COALESCE($4, status),
       updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [id, updates.name?.trim() || null, updates.role ? normalizeRole(updates.role) : null, updates.status || null]
  );
  return mapRow(res.rows[0]);
}

/** Changes the signed-in admin's own email/password after re-checking the current password. */
export async function updateOwnCredentials(
  currentEmail: string,
  currentPassword: string,
  changes: { email?: string; newPassword?: string }
): Promise<AdminUser> {
  const me = await verifyAdminLogin(currentEmail, currentPassword);
  if (!me) throw new Error("Your current password is incorrect.");
  const newEmail = changes.email?.trim().toLowerCase();
  if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) throw new Error("Please enter a valid email address.");
  if (changes.newPassword && changes.newPassword.length < 10) throw new Error("The new password must be at least 10 characters.");

  const pool = getDbPool();
  if (!pool) {
    const result = await updateAdminCredentialsInDb(newEmail || me.email, changes.newPassword);
    return { ...me, email: result.email.toLowerCase() };
  }
  if (newEmail && newEmail !== me.email) {
    const taken = await pool.query("SELECT 1 FROM admin_users WHERE LOWER(email) = $1", [newEmail]);
    if (taken.rows.length) throw new Error("Another admin already uses this email.");
  }
  const res = await pool.query(
    `UPDATE admin_users SET email = COALESCE($2, email), password = COALESCE($3, password), updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [me.id, newEmail || null, changes.newPassword ? hashPassword(changes.newPassword) : null]
  );
  return mapRow(res.rows[0]);
}

/** Owner-initiated password reset for another admin. */
export async function resetAdminPassword(id: string, newPassword: string): Promise<void> {
  const pool = requireDb();
  if (!newPassword || newPassword.length < 10) throw new Error("The password must be at least 10 characters.");
  const res = await pool.query("UPDATE admin_users SET password = $2, updated_at = NOW() WHERE id = $1", [id, hashPassword(newPassword)]);
  if (!res.rowCount) throw new Error("Admin user not found.");
}
