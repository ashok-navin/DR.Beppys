import { getDbPool } from "./db";
import { log, logFailure } from "./logger";

/**
 * Admin audit trail (table admin_audit_log, migration 004). Fire-and-forget: a logging failure
 * never blocks the admin's request. Without a database the entry goes to the server log only.
 */
export function recordAdminAction(entry: {
  actorEmail: string;
  actorRole?: string;
  action: string;
  target: string;
  details?: Record<string, unknown>;
  ip?: string | null;
}): void {
  const pool = getDbPool();
  if (!pool) {
    log.info("audit-log", { message: `[audit] ${entry.actorEmail} ${entry.action} ${entry.target}` });
    return;
  }
  pool
    .query(
      `INSERT INTO admin_audit_log (actor_email, actor_role, action, target, details, ip)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
      [
        entry.actorEmail,
        entry.actorRole || null,
        entry.action.slice(0, 20),
        entry.target.slice(0, 255),
        entry.details ? JSON.stringify(entry.details) : null,
        entry.ip || null,
      ]
    )
    .catch(logFailure("audit.record_failed", { action: entry.action }));
}

export async function getAuditLog(limit = 200): Promise<
  { id: number; actorEmail: string; actorRole: string | null; action: string; target: string; details: unknown; ip: string | null; createdAt: string }[]
> {
  const pool = getDbPool();
  if (!pool) return [];
  const res = await pool.query(
    "SELECT * FROM admin_audit_log ORDER BY created_at DESC LIMIT $1",
    [Math.min(Math.max(1, limit), 1000)]
  );
  return res.rows.map((r) => ({
    id: Number(r.id),
    actorEmail: r.actor_email,
    actorRole: r.actor_role,
    action: r.action,
    target: r.target,
    details: r.details,
    ip: r.ip,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}
