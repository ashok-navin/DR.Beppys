import fs from "fs";
import path from "path";
import crypto from "crypto";
import { AiImageJob } from "@/types";
import { getDbPool } from "./db";
import { jsonWritesAllowed } from "./data-mode";
import { budgetDecision, isStaleJob, monthStart, type BudgetDecision } from "./ai-image-rules";

/**
 * AI Studio jobs and settings. PostgreSQL when configured (schema: db/migrations/006_ai_studio.sql);
 * the JSON files are a local-development fallback only.
 */

const JOBS_FILE = path.join(process.cwd(), "src", "data", "ai-image-jobs.json");
const SETTINGS_FILE = path.join(process.cwd(), "src", "data", "ai-studio-settings.json");

function readJson<T>(file: string, fallback: T): T {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, "utf-8") || "null") ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(file: string, data: unknown): void {
  if (!jsonWritesAllowed()) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf-8");
}

const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : undefined);
const num = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));

function mapRow(r: Record<string, any>): AiImageJob {
  return {
    id: String(r.id),
    productId: r.product_id || undefined,
    productName: r.product_name || undefined,
    originalImageUrl: String(r.original_image_url),
    prompt: String(r.prompt || ""),
    stylePreset: r.style_preset || undefined,
    generatedImageUrl: r.generated_image_url || undefined,
    status: r.status || "pending",
    openaiModel: r.openai_model || undefined,
    openaiRequestId: r.openai_request_id || undefined,
    costUsd: num(r.cost_usd),
    usage: r.usage || undefined,
    promptVersion: r.prompt_version || undefined,
    finalPrompt: r.final_prompt || undefined,
    outputSize: r.output_size === "1:1" ? "1:1" : r.output_size === "4:3" ? "4:3" : undefined,
    requestedBy: r.requested_by || undefined,
    errorMessage: r.error_message || undefined,
    approvedAt: iso(r.approved_at),
    approvedBy: r.approved_by || undefined,
    rejectedAt: iso(r.rejected_at),
    rejectedBy: r.rejected_by || undefined,
    startedAt: iso(r.started_at),
    finishedAt: iso(r.finished_at),
    createdAt: iso(r.created_at) || new Date().toISOString(),
    updatedAt: iso(r.updated_at) || new Date().toISOString(),
  };
}

/** A job whose worker died is reported (and stored) as failed rather than "generating" forever. */
async function settleStale(job: AiImageJob): Promise<AiImageJob> {
  if (!isStaleJob(job)) return job;
  const updated = await updateAiJobInDb(job.id, {
    status: "failed",
    errorMessage: "Generation did not finish (the server may have restarted). Try again.",
    finishedAt: new Date().toISOString(),
  });
  return updated || job;
}

export async function getAiJobsFromDb(productId?: string): Promise<AiImageJob[]> {
  const pool = getDbPool();
  let jobs: AiImageJob[];
  if (pool) {
    const res = productId
      ? await pool.query("SELECT * FROM ai_image_jobs WHERE product_id = $1 ORDER BY created_at DESC LIMIT 200", [productId])
      : await pool.query("SELECT * FROM ai_image_jobs ORDER BY created_at DESC LIMIT 200");
    jobs = res.rows.map(mapRow);
  } else {
    const all = readJson<AiImageJob[]>(JOBS_FILE, []);
    jobs = productId ? all.filter((j) => j.productId === productId) : all;
  }
  return Promise.all(jobs.map(settleStale));
}

export async function getApprovedAiImagesForProduct(productId: string): Promise<AiImageJob[]> {
  const pool = getDbPool();
  if (pool) {
    const res = await pool.query(
      "SELECT * FROM ai_image_jobs WHERE product_id = $1 AND status = 'approved' AND generated_image_url IS NOT NULL ORDER BY approved_at",
      [productId]
    );
    return res.rows.map(mapRow);
  }
  return readJson<AiImageJob[]>(JOBS_FILE, []).filter(
    (j) => j.productId === productId && j.status === "approved" && Boolean(j.generatedImageUrl)
  );
}

export async function getAiJobByIdFromDb(id: string): Promise<AiImageJob | null> {
  const pool = getDbPool();
  let job: AiImageJob | null;
  if (pool) {
    const res = await pool.query("SELECT * FROM ai_image_jobs WHERE id = $1", [id]);
    job = res.rows[0] ? mapRow(res.rows[0]) : null;
  } else {
    job = readJson<AiImageJob[]>(JOBS_FILE, []).find((j) => j.id === id) || null;
  }
  return job ? settleStale(job) : null;
}

/* ───────────── Settings & monthly usage ───────────── */

export interface AiStudioSettings {
  monthlyBudgetUsd: number | null;
  updatedBy?: string;
  updatedAt?: string;
}

export async function getAiStudioSettings(): Promise<AiStudioSettings> {
  const pool = getDbPool();
  if (pool) {
    const res = await pool.query("SELECT * FROM ai_studio_settings WHERE id = 1");
    const r = res.rows[0];
    return {
      monthlyBudgetUsd: r && r.monthly_budget_usd !== null ? Number(r.monthly_budget_usd) : null,
      updatedBy: r?.updated_by || undefined,
      updatedAt: iso(r?.updated_at),
    };
  }
  return readJson<AiStudioSettings>(SETTINGS_FILE, { monthlyBudgetUsd: null });
}

export async function updateAiStudioSettings(monthlyBudgetUsd: number | null, actor: string): Promise<AiStudioSettings> {
  const pool = getDbPool();
  if (pool) {
    await pool.query(
      `INSERT INTO ai_studio_settings (id, monthly_budget_usd, updated_by, updated_at) VALUES (1, $1, $2, CURRENT_TIMESTAMP)
       ON CONFLICT (id) DO UPDATE SET monthly_budget_usd = EXCLUDED.monthly_budget_usd, updated_by = EXCLUDED.updated_by, updated_at = CURRENT_TIMESTAMP`,
      [monthlyBudgetUsd, actor]
    );
    return getAiStudioSettings();
  }
  const next: AiStudioSettings = { monthlyBudgetUsd, updatedBy: actor, updatedAt: new Date().toISOString() };
  writeJson(SETTINGS_FILE, next);
  return next;
}

export interface AiMonthUsage {
  spentUsd: number;
  generatedThisMonth: number;
  inFlight: number;
  /** Most expensive recent job: what a new job is assumed to cost when checking the budget */
  reservePerJobUsd: number;
  budgetUsd: number | null;
}

type Queryable = { query: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, any>[] }> };

async function monthUsageFrom(db: Queryable | null, budgetUsd: number | null): Promise<AiMonthUsage> {
  const since = monthStart();
  if (db) {
    const res = await db.query(
      `SELECT
         COALESCE(SUM(cost_usd) FILTER (WHERE created_at >= $1), 0) AS spent,
         COUNT(*) FILTER (WHERE created_at >= $1 AND cost_usd IS NOT NULL) AS generated,
         COUNT(*) FILTER (WHERE status IN ('queued','generating') AND COALESCE(started_at, created_at) > now() - interval '5 minutes') AS in_flight,
         COALESCE((SELECT MAX(cost_usd) FROM (SELECT cost_usd FROM ai_image_jobs WHERE cost_usd IS NOT NULL ORDER BY created_at DESC LIMIT 20) recent), 0) AS reserve
       FROM ai_image_jobs`,
      [since]
    );
    const r = res.rows[0] || {};
    return {
      spentUsd: Number(r.spent) || 0,
      generatedThisMonth: Number(r.generated) || 0,
      inFlight: Number(r.in_flight) || 0,
      reservePerJobUsd: Number(r.reserve) || 0,
      budgetUsd,
    };
  }
  const all = readJson<AiImageJob[]>(JOBS_FILE, []);
  const month = all.filter((j) => Date.parse(j.createdAt) >= since.getTime());
  const costed = all.filter((j) => typeof j.costUsd === "number").slice(0, 20);
  return {
    spentUsd: month.reduce((s, j) => s + (j.costUsd || 0), 0),
    generatedThisMonth: month.filter((j) => typeof j.costUsd === "number").length,
    inFlight: all.filter((j) => (j.status === "queued" || j.status === "generating") && !isStaleJob(j)).length,
    reservePerJobUsd: costed.reduce((m, j) => Math.max(m, j.costUsd || 0), 0),
    budgetUsd,
  };
}

export async function getAiMonthUsage(): Promise<AiMonthUsage> {
  const settings = await getAiStudioSettings();
  return monthUsageFrom(getDbPool(), settings.monthlyBudgetUsd);
}

/* ───────────── Jobs ───────────── */

export type NewAiJob = Pick<
  AiImageJob,
  "productId" | "productName" | "originalImageUrl" | "prompt" | "stylePreset" | "openaiModel" | "promptVersion" | "finalPrompt" | "outputSize" | "requestedBy"
>;

export type ReserveResult = { ok: true; job: AiImageJob } | { ok: false; decision: Exclude<BudgetDecision, { allowed: true }> };

/**
 * Checks the monthly budget and creates a "queued" job in one step. In PostgreSQL the check and the
 * insert run under a transaction-level advisory lock, so two clicks at once can't both pass a nearly
 * spent budget.
 */
export async function reserveAiJob(input: NewAiJob): Promise<ReserveResult> {
  const now = new Date().toISOString();
  const job: AiImageJob = { ...input, id: `ai-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`, status: "queued", createdAt: now, updatedAt: now };

  const pool = getDbPool();
  if (pool) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext('ai-studio-budget'))");
      const settings = await client.query("SELECT monthly_budget_usd FROM ai_studio_settings WHERE id = 1");
      const budget = settings.rows[0]?.monthly_budget_usd;
      const usage = await monthUsageFrom(client, budget === null || budget === undefined ? null : Number(budget));
      const decision = budgetDecision({ budgetUsd: usage.budgetUsd, spentUsd: usage.spentUsd, inFlight: usage.inFlight, reservePerJobUsd: usage.reservePerJobUsd });
      if (!decision.allowed) {
        await client.query("ROLLBACK");
        return { ok: false, decision };
      }
      await client.query(
        `INSERT INTO ai_image_jobs (id, product_id, product_name, original_image_url, prompt, style_preset, status,
           openai_model, prompt_version, final_prompt, output_size, requested_by)
         VALUES ($1,$2,$3,$4,$5,$6,'queued',$7,$8,$9,$10,$11)`,
        [job.id, job.productId || null, job.productName || null, job.originalImageUrl, job.prompt, job.stylePreset || null,
          job.openaiModel || null, job.promptVersion || null, job.finalPrompt || null, job.outputSize || null, job.requestedBy || null]
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    return { ok: true, job };
  }

  const usage = await getAiMonthUsage();
  const decision = budgetDecision({ budgetUsd: usage.budgetUsd, spentUsd: usage.spentUsd, inFlight: usage.inFlight, reservePerJobUsd: usage.reservePerJobUsd });
  if (!decision.allowed) return { ok: false, decision };
  const list = readJson<AiImageJob[]>(JOBS_FILE, []);
  writeJson(JOBS_FILE, [job, ...list]);
  return { ok: true, job };
}

const COLUMN: Partial<Record<keyof AiImageJob, string>> = {
  productId: "product_id",
  productName: "product_name",
  generatedImageUrl: "generated_image_url",
  status: "status",
  openaiModel: "openai_model",
  openaiRequestId: "openai_request_id",
  costUsd: "cost_usd",
  usage: "usage",
  errorMessage: "error_message",
  approvedAt: "approved_at",
  approvedBy: "approved_by",
  rejectedAt: "rejected_at",
  rejectedBy: "rejected_by",
  startedAt: "started_at",
  finishedAt: "finished_at",
};

/**
 * Updates the given fields. `expectStatus` makes the update conditional (compare-and-set), so two
 * approvals or an approval racing a rejection can't both win; returns null when nothing matched.
 */
export async function updateAiJobInDb(
  id: string,
  updates: Partial<AiImageJob>,
  expectStatus?: AiImageJob["status"][]
): Promise<AiImageJob | null> {
  const pool = getDbPool();
  if (pool) {
    const sets: string[] = [];
    const values: unknown[] = [id];
    for (const [key, value] of Object.entries(updates)) {
      const col = COLUMN[key as keyof AiImageJob];
      if (!col) continue;
      values.push(col === "usage" && value !== undefined && value !== null ? JSON.stringify(value) : value ?? null);
      sets.push(`${col} = $${values.length}`);
    }
    let where = "id = $1";
    if (expectStatus?.length) {
      values.push(expectStatus);
      where += ` AND status = ANY($${values.length})`;
    }
    const res = await pool.query(
      `UPDATE ai_image_jobs SET ${[...sets, "updated_at = CURRENT_TIMESTAMP"].join(", ")} WHERE ${where} RETURNING *`,
      values
    );
    return res.rows[0] ? mapRow(res.rows[0]) : null;
  }

  const list = readJson<AiImageJob[]>(JOBS_FILE, []);
  const idx = list.findIndex((j) => j.id === id);
  if (idx < 0) return null;
  if (expectStatus?.length && !expectStatus.includes(list[idx].status)) return null;
  const updated: AiImageJob = { ...list[idx], ...updates, updatedAt: new Date().toISOString() };
  list[idx] = updated;
  writeJson(JOBS_FILE, list);
  return updated;
}

/** Deletes a job unless it is approved or still running (conditional, so it can't race an approval). */
export async function deleteAiJobFromDb(id: string): Promise<boolean> {
  const pool = getDbPool();
  if (pool) {
    const res = await pool.query(
      "DELETE FROM ai_image_jobs WHERE id = $1 AND status NOT IN ('approved','queued','generating')",
      [id]
    );
    return (res.rowCount || 0) > 0;
  }
  const list = readJson<AiImageJob[]>(JOBS_FILE, []);
  const next = list.filter((j) => !(j.id === id && !["approved", "queued", "generating"].includes(j.status)));
  writeJson(JOBS_FILE, next);
  return next.length !== list.length;
}
