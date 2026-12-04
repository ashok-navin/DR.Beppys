#!/usr/bin/env node
/**
 * Minimal SQL migration runner for Dr Beppy's.
 *
 *   npm run db:migrate            apply pending migrations in db/migrations (in filename order)
 *   npm run db:migrate -- --status   list applied / pending migrations without changing anything
 *
 * Connection: DATABASE_URL, or DB_HOST / DB_PORT / DB_NAME / DB_USER / DB_PASSWORD / DB_SSL
 * (same variables as the app). Each migration runs in its own transaction and is recorded in
 * schema_migrations with a checksum; an edited, already-applied migration stops the run.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";

const DIR = path.join(process.cwd(), "db", "migrations");
const statusOnly = process.argv.includes("--status");

function sslConfig() {
  // Same options as src/lib/db.ts: DB_SSL_CA (PEM) / DB_SSL_CA_FILE (path) verify the server certificate;
  // DB_SSL=verify uses the system CAs; DB_SSL=true|require encrypts without verification (not recommended).
  const caText = process.env.DB_SSL_CA || (process.env.DB_SSL_CA_FILE ? fs.readFileSync(process.env.DB_SSL_CA_FILE, "utf8") : "");
  if (caText) return { ca: caText, rejectUnauthorized: true };
  if (process.env.DB_SSL === "verify") return { rejectUnauthorized: true };
  if (process.env.DB_SSL === "true" || process.env.DB_SSL === "require") {
    console.warn("Warning: DB_SSL without a CA does not verify the database certificate. Set DB_SSL_CA_FILE.");
    return { rejectUnauthorized: false };
  }
  return undefined;
}

function clientConfig() {
  const ssl = sslConfig();
  if (process.env.DATABASE_URL) return { connectionString: process.env.DATABASE_URL, ssl };
  if (!process.env.DB_PASSWORD) {
    console.error("No database configured: set DATABASE_URL or DB_HOST/DB_NAME/DB_USER/DB_PASSWORD.");
    process.exit(1);
  }
  return {
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME || "drbeepys_db",
    user: process.env.DB_USER || "postgres",
    password: process.env.DB_PASSWORD,
    ssl,
  };
}

const files = fs
  .readdirSync(DIR)
  .filter((f) => /^\d{3}_.+\.sql$/.test(f))
  .sort();

const client = new pg.Client(clientConfig());
await client.connect();
try {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name VARCHAR(255) PRIMARY KEY,
      checksum VARCHAR(64) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
  const applied = new Map(
    (await client.query("SELECT name, checksum FROM schema_migrations")).rows.map((r) => [r.name, r.checksum])
  );

  let ran = 0;
  for (const file of files) {
    const sql = fs.readFileSync(path.join(DIR, file), "utf8");
    const checksum = crypto.createHash("sha256").update(sql).digest("hex");
    if (applied.has(file)) {
      if (applied.get(file) !== checksum) {
        throw new Error(`${file} was changed after it was applied. Add a new migration instead of editing it.`);
      }
      if (statusOnly) console.log(`applied  ${file}`);
      continue;
    }
    if (statusOnly) {
      console.log(`pending  ${file}`);
      continue;
    }
    process.stdout.write(`applying ${file} ... `);
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [file, checksum]);
      await client.query("COMMIT");
      console.log("done");
      ran++;
    } catch (err) {
      await client.query("ROLLBACK");
      console.log("FAILED");
      throw err;
    }
  }
  if (!statusOnly) console.log(ran ? `${ran} migration(s) applied.` : "Database is up to date.");
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await client.end();
}
