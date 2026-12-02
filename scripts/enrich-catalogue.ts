// From site/: pnpm exec tsx scripts/enrich-catalogue.ts ../.scratch/mcp/batches/misc-01.json
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { isDeepStrictEqual } from "node:util"

import { allRecordings } from "../data/catalogue"
import { CATEGORIES } from "../data/categories"
import type { Recording } from "../data/recording"

const fields = [
  "description",
  "tags",
  "libraries",
  "platform",
  "licence",
  "sourceRef",
  "interactions",
  "motion",
] as const
const expected = ["id", ...fields].sort()
type Draft = Required<Pick<Recording, "id" | (typeof fields)[number]>>

const [, , batch] = process.argv
if (!batch) throw new Error("Specify one batch JSON file.")
const drafts: unknown = JSON.parse(readFileSync(batch, "utf8"))
if (!Array.isArray(drafts) || !drafts.length || drafts.length > 100) {
  throw new Error("Supply 1 to 100 Recordings per batch.")
}

// Prepare every edit before writing. Select paths from the Category table, never from the draft.
const files = new Map<string, string>()
const seen = new Set<string>()
for (const input of drafts) {
  if (!input || !isDeepStrictEqual(Object.keys(input).sort(), expected)) {
    throw new Error("Each draft needs an id and the eight enrichment fields.")
  }
  const draft = input as Draft
  const recording = allRecordings.find((r) => r.id === draft.id)
  if (!recording || seen.has(draft.id))
    throw new Error(`Unknown or duplicate Recording: ${draft.id}`)
  seen.add(draft.id)
  if (
    fields.every((field) => isDeepStrictEqual(recording[field], draft[field]))
  )
    continue
  if (fields.some((field) => field in recording))
    throw new Error(`Review the existing enrichment for ${draft.id}.`)

  const file = join(
    __dirname,
    "../data",
    CATEGORIES[recording.category].file + ".ts"
  )
  const text = files.get(file) ?? readFileSync(file, "utf8")
  // The id line may carry a trailing comment, so the anchor stops at the comma
  // and the insert point is the end of that line either way.
  const anchor = `    id: ${JSON.stringify(recording.id)},`
  const start = text.indexOf(anchor)
  if (
    start < 0 ||
    start !== text.lastIndexOf(anchor) ||
    (start > 0 && text[start - 1] !== "\n")
  )
    throw new Error(`No unique id line for ${draft.id}.`)
  const at = text.indexOf("\n", start) + 1
  // Encode values as JSON literals. Draft text cannot insert TypeScript statements.
  const additions = fields
    .map((key) => `    ${key}: ${JSON.stringify(draft[key])},\n`)
    .join("")
  files.set(file, text.slice(0, at) + additions + text.slice(at))
}
for (const [path, text] of files) writeFileSync(path, text)
console.log(
  `Checked ${seen.size} Recordings. Changed ${files.size} Category files.`
)
