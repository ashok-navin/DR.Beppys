/**
 * Data-mode policy.
 *
 * When a PostgreSQL connection is configured (DATABASE_URL or DB_PASSWORD), the database is the ONLY
 * source of truth: database errors are raised instead of silently falling back to the JSON files in
 * src/data/, and JSON files are never written. This prevents "split" data where some orders, stock
 * changes or settings live in the database and others on local disk.
 *
 * Without a database (local development / demo), the JSON files remain the data store.
 */

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL || process.env.DB_PASSWORD);
}

/** JSON files may only be written when no database is configured. */
export function jsonWritesAllowed(): boolean {
  return !isDatabaseConfigured();
}

/** Call at the start of a catch block around a database operation. */
export function rethrowIfDatabaseRequired(err: unknown): void {
  if (isDatabaseConfigured()) {
    throw err instanceof Error ? err : new Error(String(err));
  }
}
