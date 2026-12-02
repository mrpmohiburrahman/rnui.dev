import type { McpServer } from "@modelcontextprotocol/server"
import { z } from "zod4"

import { allRecordings } from "../../data/catalogue"
import { CATEGORY_NAMES } from "../../data/categories"
import type { Recording } from "../../data/recording"
import { searchRecordings } from "./search"
import { recordingUrls } from "./urls"

export const catalogueCache = { ttlMs: 300_000, cacheScope: "public" } as const
const annotations = { readOnlyHint: true, openWorldHint: false }
const noArgs = z.strictObject({})
// Three legacy ids use letters outside the ULID alphabet.
const id = z
  .string()
  .regex(/^[0-9A-Z]{26}$/, "Use a 26-character Recording id from search.")
  .describe("The 26-character recording ID from a search result.")
const term = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/[^\s-]/, "Use at least one keyword.")
const searchInput = z.strictObject({
  query: term.describe(
    "Keywords to match in the catalogue, such as animated tab bar."
  ),
  category: term
    .optional()
    .describe("Category name from list_categories, such as Buttons."),
  contributor: term
    .optional()
    .describe("Contributor name from list_contributors."),
  tag: term.optional().describe("One tag from a recording, such as drag."),
})
const facet = z.object({ name: z.string(), count: z.int().nonnegative() })
const count = z.int().nonnegative().nullable()
const snippet = z.object({
  id,
  caption: z.string(),
  contributor: z.string(),
  category: z.string(),
  description: z.string().nullable(),
  tags: z.array(z.string()),
  source: z.httpUrl(),
  demoUrl: z.httpUrl(),
  posterUrl: z.httpUrl(),
  pageUrl: z.httpUrl(),
  stillUrl: z.httpUrl(),
  view_count: count,
  vote_count: count,
})
// These fields come only from the local catalogue. The schema also strips unknown keys.
const fullRecording = snippet.extend({
  demoPath: z.string(),
  posterPath: z.string(),
  durationMs: z.number().optional(),
  aspect: z.number().optional(),
  hue: z.number().optional(),
  twitterId: z.string().optional(),
  linkedInId: z.string().optional(),
  githubId: z.string().optional(),
  created_at: z.string().optional(),
  isNew: z.boolean().optional(),
  libraries: z.union([z.array(z.string()), z.literal("unknown")]).optional(),
  platform: z.string().optional(),
  licence: z.string().optional(),
  sourceRef: z
    .object({
      host: z.string(),
      repo: z.string(),
      path: z.string().nullable(),
      ref: z.string().nullable(),
    })
    .nullable()
    .optional(),
  interactions: z.array(z.string()).optional(),
  motion: z.array(z.string()).optional(),
  promptAccess: z.object({
    available: z.boolean(),
    requiresSignIn: z.boolean(),
    pageUrl: z.httpUrl(),
    note: z.string(),
    sourceWarning: z.string(),
  }),
})

function reply(structuredContent: Record<string, unknown>, isError = false) {
  return {
    structuredContent,
    content: [
      { type: "text" as const, text: JSON.stringify(structuredContent) },
    ],
    // The protocol defines cache hints for tools/list, not tools/call.
    // Carry the application hint in result metadata for tool calls.
    _meta: isError ? { ttlMs: 0, cacheScope: "private" } : catalogueCache,
    ...(isError ? { isError: true } : {}),
  }
}

function listBy(key: "category" | "contributor") {
  const counts = new Map<string, number>()
  if (key === "category") {
    for (const name of CATEGORY_NAMES) counts.set(name, 0)
  }
  for (const row of allRecordings)
    counts.set(row[key], (counts.get(row[key]) ?? 0) + 1)
  return Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) =>
    a.name.localeCompare(b.name, "en")
  )
}

function publicCount(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null
}

async function readCounts() {
  // Both site pages and MCP use this same five-minute Next cache entry.
  // Load the action only when a tool actually needs counts.
  const counts = new Map<
    string,
    { view_count: number | null; vote_count: number | null }
  >()
  try {
    const { getRecordings } = await import("../../app/actions/get-recordings")
    for (const row of await getRecordings()) {
      counts.set(row.id, {
        view_count: publicCount(row.view_count),
        vote_count: publicCount(row.vote_count),
      })
    }
  } catch {
    // A count service failure must not expose its error or hide local Recordings.
    console.warn("MCP Recording counts are unavailable.")
  }
  return counts
}

function present(
  recording: Recording,
  counts: Awaited<ReturnType<typeof readCounts>>
) {
  const urls = recordingUrls(recording)
  return {
    ...recording,
    description: recording.description ?? null,
    tags: recording.tags ?? [],
    ...urls,
    ...(counts.get(recording.id) ?? { view_count: null, vote_count: null }),
    promptAccess: {
      available: true,
      requiresSignIn: true,
      pageUrl: urls.pageUrl,
      note: "The recording page offers a build prompt after sign-in. MCP does not return build prompts.",
      sourceWarning:
        "The free source URL points to the original GitHub repository and may fail to run due to React Native, Expo, Reanimated, or Skia version mismatches.",
    },
  }
}

export function registerCatalogueTools(server: McpServer) {
  server.registerTool(
    "list_categories",
    {
      description:
        "List Category names and the number of Recordings in each Category.",
      annotations,
      inputSchema: noArgs,
      outputSchema: z.object({ categories: z.array(facet) }),
    },
    () => reply({ categories: listBy("category") })
  )

  server.registerTool(
    "list_contributors",
    {
      description:
        "List Contributor names and the number of Recordings from each Contributor.",
      annotations,
      inputSchema: noArgs,
      outputSchema: z.object({ contributors: z.array(facet) }),
    },
    () => reply({ contributors: listBy("contributor") })
  )

  server.registerTool(
    "fetch",
    {
      description:
        "Read one Recording by id. A null count means the count is unavailable.",
      annotations,
      inputSchema: z.strictObject({ id }),
      outputSchema: fullRecording,
    },
    async ({ id }) => {
      const recording = allRecordings.find((row) => row.id === id)
      if (!recording)
        return reply(
          {
            error: {
              code: "RECORDING_NOT_FOUND",
              message:
                "No Recording has this id. Use search to find a Recording id.",
            },
          },
          true
        )
      return reply(fullRecording.parse(present(recording, await readCounts())))
    }
  )

  server.registerTool(
    "search",
    {
      description:
        "Find up to 10 Recordings by keyword. All keywords must match. Try fewer words if no Recording matches.",
      annotations,
      inputSchema: searchInput,
      outputSchema: z.object({ results: z.array(snippet) }),
    },
    async (input) => {
      const matches = searchRecordings(allRecordings, input)
      if (matches.length === 0) return reply({ results: [] })
      const counts = await readCounts()
      return reply({
        results: matches.map((recording) =>
          snippet.parse(present(recording, counts))
        ),
      })
    }
  )
}
