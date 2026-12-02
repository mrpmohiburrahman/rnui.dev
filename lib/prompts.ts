// lib/prompts.ts
//
// Server-only reader for Recording build prompts.
//
// In production, prompts are read strictly from the private Cloudflare D1
// `prompts` table (migration 0003_prompts.sql) so prompt text never enters the
// public git repository or build output.
//
// In local development and tests (when D1 env vars are unset), falls back to
// gitignored `data/prompts/<id>.md` files on disk.
//
// Never import this module from a client component or static export script:
// prompts are served only by `GET /api/prompts/[id]` to authenticated Readers.

import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { d1Query } from "./d1"

const RECORDING_ID_PATTERN = /^[0-9A-Z]{26}$/

/**
 * Security headers applied to every response from `GET /api/prompts/[id]`.
 * Prevents caching, indexing, and AI/bot scraping of prompt responses.
 */
export const PROMPT_SECURITY_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
  Vary: "Authorization",
  "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet, noai, noimageai",
} as const

/** Validate a 26-character Recording id before querying storage. */
export function isRecordingId(value: string): boolean {
  return RECORDING_ID_PATTERN.test(value)
}

function hasD1Config(): boolean {
  return Boolean(
    process.env.CLOUDFLARE_ACCOUNT_ID &&
      process.env.CLOUDFLARE_D1_DATABASE_ID &&
      process.env.CLOUDFLARE_D1_API_TOKEN
  )
}

function candidatePromptDirs(): string[] {
  const fromModule = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../data/prompts"
  )
  const fromCwd = path.resolve(process.cwd(), "data/prompts")
  const fromSiteCwd = path.resolve(process.cwd(), "site/data/prompts")
  return Array.from(new Set([fromModule, fromCwd, fromSiteCwd]))
}

async function readPromptFromD1(id: string): Promise<string | null> {
  const rows = await d1Query(
    "SELECT markdown FROM prompts WHERE recording_id = ? LIMIT 1",
    [id]
  )
  const raw = rows[0]?.markdown
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : null
}

async function readPromptFromDisk(id: string): Promise<string | null> {
  const fileName = `${id}.md`
  for (const dir of candidatePromptDirs()) {
    const resolved = path.resolve(dir, fileName)
    if (path.dirname(resolved) !== dir) continue
    try {
      const content = await readFile(resolved, "utf8")
      const trimmed = content.trim()
      return trimmed.length > 0 ? trimmed : null
    } catch (error: unknown) {
      const code =
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code?: unknown }).code)
          : ""
      if (code === "ENOENT") continue
      throw error
    }
  }
  return null
}

/**
 * Read one Recording's build prompt from private server-only storage.
 * Uses Cloudflare D1 whenever configured, fails closed in production if D1
 * credentials are missing, and falls back to local gitignored files in dev/test.
 */
export async function readRecordingPrompt(id: string): Promise<string | null> {
  if (!isRecordingId(id)) return null

  if (hasD1Config()) {
    return readPromptFromD1(id)
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID and " +
        "CLOUDFLARE_D1_API_TOKEN must be set in production to serve prompts."
    )
  }

  return readPromptFromDisk(id)
}
