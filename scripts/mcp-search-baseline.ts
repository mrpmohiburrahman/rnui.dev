// Ticket 17, run A. Read only the frozen export. Do not load the live merge.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import type { Recording } from "../data/recording"
import { searchRecordings } from "../lib/mcp/search"
import { matchesSearchTerm } from "../lib/recording-search"

const root = fileURLToPath(new URL("../../", import.meta.url))
const research = `${root}.scratch/mcp/research/`
const goldHash =
  "2a8ad3c29570eea406afd02c8d3d255958daaf1e1ac1db07d5629bd505a48579"
const protocolHash =
  "9f5f5073fa06a355d75bda9afec57391144c0bd8fb8d0d49793b96d9f12cd275"
const membershipHash =
  "4e790f8061adb67aa14dacc7f663fa4b57c1987bb4dc80a705b7748197159dfd"
const sha = (bytes: Buffer | string) =>
  createHash("sha256").update(bytes).digest("hex")
const hashFile = (path: string) => sha(readFileSync(path))

function requireValue(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function readGold() {
  const bytes = readFileSync(`${research}mcp-search-gold-v1.tsv`)
  requireValue(
    sha(bytes) === goldHash,
    "Gold labels differ from the frozen labels."
  )
  const lines = bytes.toString("utf8").trimEnd().split("\n").slice(1)
  return lines.map((line) => {
    const [id, queryClass, form, query, ids] = line.split("\t")
    return {
      id,
      queryClass,
      form,
      query,
      gold: ids === "-" ? [] : ids.split(","),
    }
  })
}

type GoldRow = ReturnType<typeof readGold>[number]

function inspectCatalogue(recordings: Recording[], gold: GoldRow[]) {
  requireValue(
    Array.isArray(recordings),
    "The snapshot must contain a JSON array."
  )
  const ids = new Set(recordings.map((recording) => recording.id))
  requireValue(
    recordings.length === 485 && ids.size === 485,
    "Expected 485 distinct Recordings."
  )
  requireValue(
    sha([...ids].sort().join("\n") + "\n") === membershipHash,
    "Catalogue membership changed."
  )
  const coverage: Record<string, { total: number; complete: number }> = {}
  const enrichment = [
    "description",
    "tags",
    "libraries",
    "platform",
    "licence",
    "sourceRef",
    "interactions",
    "motion",
  ] as const
  for (const r of recordings) {
    requireValue(
      [r.caption, r.contributor, r.category].every(
        (s) => typeof s === "string" && s.length > 0
      ),
      `Invalid text in ${r.id}.`
    )
    const count = (coverage[r.category] ??= { total: 0, complete: 0 })
    count.total++
    if (enrichment.every((key) => r[key] !== undefined)) count.complete++
  }
  requireValue(
    Object.keys(coverage).length === 18 && coverage.Misc?.total === 275,
    "Category counts differ from the protocol."
  )
  requireValue(
    coverage.Misc.complete >= 25,
    "The snapshot lacks the first complete Misc batch."
  )
  for (const row of gold) {
    requireValue(
      row.gold.every((id) => ids.has(id)),
      `The snapshot lacks a target for ${row.id}.`
    )
  }
  return { ids, coverage }
}

function score(row: GoldRow, ranked: string[], corpusIds: Set<string>) {
  requireValue(
    ranked.length <= 10 && ranked.length === new Set(ranked).size,
    `Invalid ranked list for ${row.id}.`
  )
  requireValue(
    ranked.every((id) => corpusIds.has(id)),
    `Unknown result for ${row.id}.`
  )
  const relevantRanks = ranked.flatMap((id, index) =>
    row.gold.includes(id) ? [index + 1] : []
  )
  const hits5 = relevantRanks.filter((rank) => rank <= 5).length
  return {
    id: row.id,
    class: row.queryClass,
    form: row.form,
    goldSize: row.gold.length,
    ranked,
    relevantRanks,
    hits5,
    hits10: relevantRanks.length,
    recall5: row.gold.length ? hits5 / row.gold.length : null,
    recall10: row.gold.length ? relevantRanks.length / row.gold.length : null,
    rr10: row.gold.length
      ? relevantRanks.length
        ? 1 / relevantRanks[0]
        : 0
      : null,
  }
}

type Scored = ReturnType<typeof score>

function summarize(rows: Scored[]) {
  const positives = rows.filter((row) => row.goldSize > 0)
  const negatives = rows.length - positives.length
  const empty = rows.filter((row) => row.ranked.length === 0).length
  const falseReturns = rows.filter(
    (row) => !row.goldSize && row.ranked.length > 0
  ).length
  const mean = (metric: "recall5" | "recall10" | "rr10") =>
    positives.length
      ? positives.reduce((sum, row) => sum + (row[metric] ?? 0), 0) /
        positives.length
      : null
  return {
    queries: rows.length,
    positives: positives.length,
    negatives,
    empty,
    falseReturns,
    recall5: mean("recall5"),
    recall10: mean("recall10"),
    mrr10: mean("rr10"),
    zeroResultRate: empty / rows.length,
    negativeFalseReturnRate: negatives ? falseReturns / negatives : null,
  }
}

function arm(rows: Scored[]) {
  const grouped = (key: "class" | "form") =>
    Object.fromEntries(
      [...new Set(rows.map((row) => row[key]))].map((value) => [
        value,
        summarize(rows.filter((row) => row[key] === value)),
      ])
    )
  return {
    overall: summarize(rows),
    byClass: grouped("class"),
    byForm: grouped("form"),
    queries: rows,
  }
}

function revision(value: string) {
  requireValue(/^[0-9a-f]{40}$/.test(value), "Supply a full Git commit ID.")
  const result = execFileSync(
    "git",
    ["rev-parse", "--verify", `${value}^{commit}`],
    { cwd: root, encoding: "utf8" }
  ).trim()
  requireValue(result === value, "Git revision is not a commit.")
  return value
}

// Some worktrees contain generated or untracked files. Do not attribute those bytes to Git.
function verifyBlob(commit: string, path: string, actual: string) {
  const entry = execFileSync("git", ["ls-tree", commit, "--", path], {
    cwd: root,
    encoding: "utf8",
  }).trim()
  if (!entry) return "not tracked at revision"
  const blob = execFileSync("git", ["show", `${commit}:${path}`], {
    cwd: root,
    maxBuffer: 16 * 1024 * 1024,
  })
  requireValue(
    sha(blob) === actual,
    `File differs from the specified commit: ${path}`
  )
  return "verified"
}

function main() {
  const [snapshot, expectedHash, catalogueCommit, searchCommit, ...extra] =
    process.argv.slice(2)
  requireValue(
    snapshot &&
      expectedHash &&
      catalogueCommit &&
      searchCommit &&
      !extra.length,
    "Usage: tsx scripts/mcp-search-baseline.ts SNAPSHOT SHA256 CATALOGUE_COMMIT SEARCH_COMMIT"
  )
  requireValue(
    hashFile(`${research}mcp-search-prereg-v1.md`) === protocolHash,
    "The protocol differs from the frozen version."
  )
  const bytes = readFileSync(snapshot)
  requireValue(sha(bytes) === expectedHash, "Snapshot SHA-256 does not match.")
  const provenance = {
    snapshotSha256: expectedHash,
    goldSha256: goldHash,
    protocolSha256: protocolHash,
    catalogueCommit: revision(catalogueCommit),
    searchCommit: revision(searchCommit),
    extendedModuleSha256: hashFile(`${root}site/lib/mcp/search.ts`),
    legacyModuleSha256: hashFile(`${root}site/lib/recording-search.ts`),
    exportModuleSha256: hashFile(`${root}site/scripts/export-catalogue.ts`),
    runnerSha256: hashFile(fileURLToPath(import.meta.url)),
    node: process.version,
    icu: process.versions.icu,
  }
  const revisionChecks = {
    export: verifyBlob(
      catalogueCommit,
      "site/public/catalogue.json",
      expectedHash
    ),
    exportModule: verifyBlob(
      catalogueCommit,
      "site/scripts/export-catalogue.ts",
      provenance.exportModuleSha256
    ),
    extendedModule: verifyBlob(
      searchCommit,
      "site/lib/mcp/search.ts",
      provenance.extendedModuleSha256
    ),
    legacyModule: verifyBlob(
      searchCommit,
      "site/lib/recording-search.ts",
      provenance.legacyModuleSha256
    ),
  }
  const gold = readGold()
  const recordings: Recording[] = JSON.parse(bytes.toString("utf8"))
  const { ids, coverage } = inspectCatalogue(recordings, gold)
  const legacy = arm(
    gold.map((row) =>
      score(
        row,
        recordings
          .filter((r) => matchesSearchTerm(r, row.query))
          .slice(0, 10)
          .map((r) => r.id),
        ids
      )
    )
  )
  const extended = arm(
    gold.map((row) =>
      score(
        row,
        searchRecordings(recordings, { query: row.query })
          .slice(0, 10)
          .map((r) => r.id),
        ids
      )
    )
  )
  const delta = (a: number | null, b: number | null) =>
    a === null || b === null ? null : 100 * (a - b)
  const deltaBy = (key: "byForm" | "byClass") =>
    Object.fromEntries(
      Object.keys(extended[key]).map((name) => [
        name,
        delta(extended[key][name].recall10, legacy[key][name].recall10),
      ])
    )
  console.log(
    JSON.stringify(
      {
        run: "A",
        createdUtc: new Date().toISOString(),
        provenance,
        revisionChecks,
        coverage,
        legacy,
        extended,
        recall10DeltaPercentagePoints: {
          overall: delta(extended.overall.recall10, legacy.overall.recall10),
          byClass: deltaBy("byClass"),
          byForm: deltaBy("byForm"),
        },
      },
      null,
      2
    )
  )
}

main()
