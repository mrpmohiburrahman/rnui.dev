// scripts/prompts-d1-sync.ts
//
// Apply migration 0003_prompts.sql (if pending) and sync local gitignored
// `data/prompts/<id>.md` files into Cloudflare D1 (`prompts` table), then
// verify row counts against `allRecordings`.
//
// Usage:
//   pnpm prompts:d1:sync --status   # read-only check against D1
//   pnpm prompts:d1:sync            # migrate + upsert all prompts + verify
//
// Transport:
//   - If CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, and
//     CLOUDFLARE_D1_API_TOKEN are set, posts to the Cloudflare D1 REST API.
//   - Otherwise uses the installed `cf` CLI (`cf d1 query`) against the
//     database configured in wrangler.toml (`c55f79bd-cd22-4a8e-9047-269024722ff7`),
//     clearing any stale CLOUDFLARE_API_TOKEN so `cf` uses its saved auth.

import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

import { allRecordings } from "../data/catalogue"

const DEFAULT_DATABASE_ID = "c55f79bd-cd22-4a8e-9047-269024722ff7"

type D1Result = {
  success: boolean
  results?: Record<string, unknown>[]
  meta?: { rows_read?: number; rows_written?: number }
}

function databaseId(): string {
  return process.env.CLOUDFLARE_D1_DATABASE_ID || DEFAULT_DATABASE_ID
}

function hasRestApiCredentials(): boolean {
  return Boolean(
    process.env.CLOUDFLARE_ACCOUNT_ID &&
      process.env.CLOUDFLARE_D1_DATABASE_ID &&
      process.env.CLOUDFLARE_D1_API_TOKEN
  )
}

async function d1ViaRest(
  sql: string,
  params: unknown[] = []
): Promise<D1Result[]> {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID!
  const database = databaseId()
  const token = process.env.CLOUDFLARE_D1_API_TOKEN!
  const url =
    `https://api.cloudflare.com/client/v4/accounts/${account}` +
    `/d1/database/${database}/query`
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ sql, params }),
  })
  const body = (await res.json()) as {
    result?: D1Result[]
    errors?: { code: number; message: string }[]
  }
  if (!res.ok || body.errors?.length) {
    const why =
      body.errors?.map((e) => e.message).join("; ") ?? `HTTP ${res.status}`
    throw new Error(why)
  }
  return body.result ?? []
}

function d1ViaCfCli(sql: string, params: unknown[] = []): D1Result[] {
  const env = { ...process.env }
  // An expired CLOUDFLARE_API_TOKEN in the shell shadows cf-cli's saved auth.
  delete env.CLOUDFLARE_API_TOKEN
  const payload =
    params.length > 0 ? JSON.stringify({ sql, params }) : JSON.stringify({ sql })
  const out = execFileSync(
    "cf",
    ["d1", "query", databaseId(), "--body", payload],
    {
      env,
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    }
  )
  const parsed = JSON.parse(out) as D1Result[]
  if (!Array.isArray(parsed) || parsed.some((r) => !r.success)) {
    throw new Error(`cf d1 query failed: ${out.slice(0, 300)}`)
  }
  return parsed
}

async function d1(sql: string, params: unknown[] = []): Promise<D1Result[]> {
  return hasRestApiCredentials()
    ? d1ViaRest(sql, params)
    : d1ViaCfCli(sql, params)
}

const BOOKKEEPING = `CREATE TABLE IF NOT EXISTS d1_migrations(
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT UNIQUE,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)`

const MIGRATION_NAME = "0003_prompts.sql"
const PROMPTS_DIR = path.join(process.cwd(), "data/prompts")
const MIGRATION_PATH = path.join(process.cwd(), "migrations", MIGRATION_NAME)

async function ensureTable(): Promise<void> {
  await d1(BOOKKEEPING)
  const [applied] = await d1(
    "SELECT name FROM d1_migrations WHERE name = ? LIMIT 1",
    [MIGRATION_NAME]
  )
  if (!applied?.results?.length) {
    const sql = readFileSync(MIGRATION_PATH, "utf8")
    await d1(
      `${sql}\nINSERT INTO d1_migrations (name) VALUES ('${MIGRATION_NAME}');`
    )
    console.log(`applied   ${MIGRATION_NAME}`)
  } else {
    console.log(`applied   ${MIGRATION_NAME} (already present)`)
  }

  const [tables] = await d1(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'prompts'"
  )
  const createSql = String(tables?.results?.[0]?.sql ?? "")
  if (!createSql || !/\bSTRICT\b/i.test(createSql)) {
    throw new Error("prompts table is missing or not STRICT in D1.")
  }
}

async function readRemoteCount(): Promise<number | null> {
  const [tables] = await d1(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'prompts'"
  )
  if (!tables?.results?.length) return null
  const [row] = await d1("SELECT COUNT(*) AS count FROM prompts")
  return Number(row?.results?.[0]?.count ?? 0)
}

async function main(): Promise<void> {
  const statusOnly = process.argv.includes("--status")
  const database = databaseId()
  const transport = hasRestApiCredentials()
    ? "REST API (CLOUDFLARE_D1_API_TOKEN)"
    : "cf-cli"
  const expectedCount = allRecordings.length

  const localFiles = allRecordings.filter((r) =>
    existsSync(path.join(PROMPTS_DIR, `${r.id}.md`))
  )
  const remoteCount = await readRemoteCount()

  console.log(`database  ${database}`)
  console.log(`transport ${transport}`)
  console.log(`catalogue ${expectedCount} Recordings`)
  console.log(`local     ${localFiles.length}/${expectedCount} prompt files`)
  console.log(
    `remote    ${remoteCount === null ? "prompts table not created yet" : `${remoteCount} rows in D1`}`
  )

  if (statusOnly) {
    return
  }

  if (localFiles.length !== expectedCount) {
    throw new Error(
      `Expected ${expectedCount} local prompt files in ${PROMPTS_DIR}, found ${localFiles.length}.`
    )
  }

  await ensureTable()

  const now = new Date().toISOString()
  // 10 rows * 3 bound params = 30 params (~20 KB per CLI call).
  const batchSize = 10
  let uploaded = 0

  for (let i = 0; i < allRecordings.length; i += batchSize) {
    const batch = allRecordings.slice(i, i + batchSize)
    const placeholders = batch.map(() => "(?, ?, ?)").join(", ")
    const params: string[] = []
    for (const recording of batch) {
      const filePath = path.join(PROMPTS_DIR, `${recording.id}.md`)
      const markdown = readFileSync(filePath, "utf8").trim()
      if (!markdown) {
        throw new Error(`Empty prompt file: ${filePath}`)
      }
      params.push(recording.id, markdown, now)
    }
    await d1(
      `INSERT INTO prompts (recording_id, markdown, updated_at) VALUES ${placeholders} ` +
        `ON CONFLICT(recording_id) DO UPDATE SET markdown = excluded.markdown, updated_at = excluded.updated_at`,
      params
    )
    uploaded += batch.length
  }

  const verifiedCount = await readRemoteCount()
  if (verifiedCount !== expectedCount) {
    throw new Error(
      `Verification failed: expected ${expectedCount} rows in prompts, found ${verifiedCount}.`
    )
  }

  console.log(`synced    ${uploaded} prompts into D1`)
  console.log(`verified  ${verifiedCount}/${expectedCount} rows present in D1`)
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
