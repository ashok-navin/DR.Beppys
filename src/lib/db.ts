import fs from "fs";
import { Pool } from "pg";
import { log } from "./logger";

let pool: Pool | null = null;
let warnedUnverifiedSsl = false;

type SslConfig = { ca?: string; rejectUnauthorized: boolean } | undefined;

/**
 * TLS options for PostgreSQL (same rules as scripts/migrate.mjs):
 *  - DB_SSL_CA (PEM text) or DB_SSL_CA_FILE (path to a PEM file): verify the server certificate against that CA.
 *  - DB_SSL=verify: verify the server certificate against the system CA store.
 *  - DB_SSL=true | require: encrypt WITHOUT verifying the certificate (MITM-able; logs a one-time warning).
 *  - otherwise: no TLS.
 */
function resolveSslConfig(): SslConfig {
  const inlineCa = process.env.DB_SSL_CA?.trim();
  const caFile = process.env.DB_SSL_CA_FILE?.trim();
  if (inlineCa || caFile) {
    // Env files often store a PEM on one line with literal "\n" sequences
    const ca = inlineCa ? inlineCa.replace(/\\n/g, "\n") : fs.readFileSync(caFile as string, "utf8");
    return { ca, rejectUnauthorized: true };
  }

  const mode = (process.env.DB_SSL || "").trim().toLowerCase();
  if (mode === "verify" || mode === "verify-full") return { rejectUnauthorized: true };
  if (mode === "true" || mode === "require") {
    if (!warnedUnverifiedSsl) {
      warnedUnverifiedSsl = true;
      console.warn(
        "[db] DB_SSL=" + mode + " encrypts the connection but does NOT verify the database certificate. " +
          "Set DB_SSL_CA_FILE (or DB_SSL_CA) to your provider's CA certificate, or DB_SSL=verify."
      );
    }
    return { rejectUnauthorized: false };
  }
  return undefined;
}

export function getDbPool(): Pool | null {
  if (pool) return pool;

  const dbPassword = process.env.DB_PASSWORD;
  const dbUrl = process.env.DATABASE_URL;

  // If neither password nor connection URL is provided, skip DB
  if (!dbPassword && !dbUrl) {
    return null;
  }

  try {
    let host = (process.env.DB_HOST || "127.0.0.1").trim();
    if (host.toLowerCase() === "localhost" || host.startsWith("/")) {
      host = "127.0.0.1";
    }
    const port = parseInt(process.env.DB_PORT || "5432", 10);
    const database = (process.env.DB_NAME || "drbeepys_db").trim();
    const user = (process.env.DB_USER || "postgres").trim();

    const cleanPassword = dbPassword ? dbPassword.trim().replace(/^["']|["']$/g, "") : undefined;

    const sslConfig = resolveSslConfig();
    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    const maxPool = Math.max(1, parseInt(process.env.DB_POOL_MAX || (isServerless ? "2" : "5"), 10) || 2);
    const idleTimeoutMillis = isServerless ? 5000 : 15000;

    if (cleanPassword) {
      pool = new Pool({
        host,
        port,
        database,
        user,
        password: cleanPassword,
        ssl: sslConfig,
        max: maxPool,
        idleTimeoutMillis,
        connectionTimeoutMillis: 10000,
      });
    } else if (dbUrl) {
      let normalizedUrl = dbUrl.trim();
      normalizedUrl = normalizedUrl.replace(/@localhost(:|\/)/i, "@127.0.0.1$1");
      pool = new Pool({
        connectionString: normalizedUrl,
        ssl: sslConfig,
        max: maxPool,
        idleTimeoutMillis,
        connectionTimeoutMillis: 10000,
      });
    }

    if (pool) {
      pool.on("error", (err) => {
        log.error("db", err, { message: "Unexpected error on idle PostgreSQL client" });
      });
    }

    return pool;
  } catch (err) {
    log.error("db", err, { message: "Failed to initialize PostgreSQL pool" });
    return null;
  }
}

export async function queryDb<T = any>(text: string, params?: any[]): Promise<T[]> {
  const p = getDbPool();
  if (!p) return [];
  try {
    const res = await p.query(text, params);
    return res.rows;
  } catch (err) {
    log.error("db", err, { message: "Database query error" });
    return [];
  }
}
