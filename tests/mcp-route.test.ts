import { beforeEach, describe, expect, it, vi } from "vitest"

import { getRecordings } from "../app/actions/get-recordings"
import { GET, POST } from "../app/api/mcp/route"
import { allRecordings } from "../data/catalogue"
import { mcpRateLimiter } from "../lib/mcp/rate-limit"

// Keep the real catalogue and its facet counts. Give a few rows known search terms.
vi.mock("../data/catalogue", async (importOriginal) => {
  const catalogue = await importOriginal<typeof import("../data/catalogue")>()
  return {
    ...catalogue,
    allRecordings: catalogue.allRecordings.map((row, i) => {
      if (i === 0)
        return {
          ...row,
          caption: "Bottom Sheet",
          tags: ["drawer", "pull-to-refresh", "test-batch", "test-synonym"],
          description: "A panel expands on contact.",
          libraries: ["fixture-library"],
          platform: "Expo",
          licence: "MIT",
          interactions: ["pinch"],
          motion: ["morph"],
          sourceRef: {
            host: "github.com",
            repo: "wcandillon/can-it-be-done-in-react-native",
            path: "reanimated-2/src/Accordion",
            ref: "master",
          },
        }
      if (i === 1)
        return {
          ...row,
          caption: "Drawer",
          tags: ["test-batch", "test-synonym"],
        }
      if (i === 7)
        return {
          ...row,
          description: "A pull to refresh animation.",
          tags: ["test-batch"],
        }
      return i < 15 ? { ...row, tags: ["test-batch"] } : row
    }),
  }
})
// The real action uses the site's cached Firestore read. No request leaves this suite.
vi.mock("../app/actions/get-recordings", () => ({ getRecordings: vi.fn() }))

const endpoint = "https://www.rnui.dev/api/mcp"
const revision = "2026-07-28"
const firstId = "01JHCYVTTEX13MBTN0J187Z4EQ"
const secondId = "01JFF8MZX970G22KKR06AEM9K3"

function rpc(
  method: string,
  params: { name?: string; arguments?: Record<string, unknown> } = {}
) {
  return new Request(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": revision,
      "mcp-method": method,
      ...(params.name ? { "mcp-name": params.name } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 7,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": revision,
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  })
}

async function result(method: string, params?: Parameters<typeof rpc>[1]) {
  const response = await POST(rpc(method, params))
  expect(response.status).toBe(200)
  expect(response.headers.has("mcp-session-id")).toBe(false)
  const body = await response.json()
  expect(body).toMatchObject({
    jsonrpc: "2.0",
    id: 7,
    result: expect.any(Object),
  })
  return body.result
}

const call = (name: string, args: Record<string, unknown> = {}) =>
  result("tools/call", { name, arguments: args })
async function data(name: string, args?: Record<string, unknown>) {
  const reply = await call(name, args)
  expect(reply.isError).not.toBe(true)
  expect(reply._meta).toMatchObject({ ttlMs: 300_000, cacheScope: "public" })
  expect(typeof reply.content[0].text).toBe("string")
  expect(reply.content[0].text.length).toBeGreaterThan(0)
  return reply.structuredContent
}

async function searchIds(
  query: string,
  filters?: Record<string, string>
): Promise<string[]> {
  const { results } = await data("search", { query, ...filters })
  return results.map((row: { id: string }) => row.id)
}

beforeEach(() => {
  mcpRateLimiter.reset()
  vi.mocked(getRecordings)
    .mockReset()
    .mockResolvedValue([{ ...allRecordings[0], view_count: 14, vote_count: 3 }])
})

describe("catalogue MCP route", () => {
  it("supports stateless discovery and advertises exactly four read-only tools", async () => {
    expect(GET).toBe(POST)
    expect((await GET(new Request(endpoint))).status).toBe(405)
    const discovery = await result("server/discover")
    expect(discovery.supportedVersions).toContain(revision)
    expect(discovery._meta["io.modelcontextprotocol/serverInfo"].name).toBe(
      "dev.rnui/catalogue"
    )
    const listing = await result("tools/list")
    expect(listing.ttlMs).toBe(300_000)
    expect(
      listing.tools.map((tool: { name: string }) => tool.name).sort()
    ).toEqual(["fetch", "list_categories", "list_contributors", "search"])
    for (const tool of listing.tools) {
      expect(tool).toMatchObject({
        annotations: { readOnlyHint: true, openWorldHint: false },
        inputSchema: { type: "object", additionalProperties: false },
        outputSchema: { type: "object" },
      })
      for (const property of Object.values<{ description?: string }>(
        tool.inputSchema.properties ?? {}
      )) {
        expect(property.description?.trim()).toBeTruthy()
      }
    }
    expect(getRecordings).not.toHaveBeenCalled()
  })

  it("rejects untrusted browser origins before dispatch", async () => {
    const request = rpc("tools/call", {
      name: "fetch",
      arguments: { id: firstId },
    })
    request.headers.set("origin", "https://other.example")
    request.headers.set("host", "other.example")
    expect((await POST(request)).status).toBe(403)
    expect(getRecordings).not.toHaveBeenCalled()
  })

  it("counts the entire catalogue by Category and by Contributor name", async () => {
    const { categories } = await data("list_categories")
    const { contributors } = await data("list_contributors")
    expect(categories).toHaveLength(18)
    expect(categories).toContainEqual({ name: "Misc", count: 283 })
    expect(contributors).toContainEqual({ name: "Pushkar Tandon", count: 3 })
    for (const facets of [categories, contributors]) {
      expect(
        facets.reduce(
          (sum: number, row: { count: number }) => sum + row.count,
          0
        )
      ).toBe(allRecordings.length)
    }
    expect(getRecordings).not.toHaveBeenCalled()
  })

  it("fetches every stored field, four URLs, and only the public numeric counts", async () => {
    // A cached row cannot replace the source, add private fields, or supply its own URLs.
    const cached = {
      ...allRecordings[0],
      source: "private",
      privateField: "hidden",
      view_count: 14,
      vote_count: 3,
    }
    vi.mocked(getRecordings).mockResolvedValue([cached])
    const item = await data("fetch", { id: firstId })
    expect(item).toMatchObject({
      ...allRecordings[0],
      view_count: 14,
      vote_count: 3,
      demoUrl: expect.stringMatching(
        /^https?:\/\/.+\/demo\/accordions\/accordion_william_candillon\.mp4$/
      ),
      posterUrl: expect.stringMatching(
        /^https?:\/\/.+\/thumbnails\/accordions\/accordion_william_candillon\.avif$/
      ),
      pageUrl: `https://www.rnui.dev/recording/${firstId}`,
      stillUrl: expect.stringMatching(
        /^https?:\/\/.+\/thumbnails\/accordions\/accordion_william_candillon\.jpg$/
      ),
      promptAccess: {
        available: true,
        requiresSignIn: true,
        pageUrl: `https://www.rnui.dev/recording/${firstId}`,
        note: expect.stringContaining("sign-in"),
        sourceWarning: expect.stringContaining("version mismatches"),
      },
    })
    expect(item).not.toHaveProperty("privateField")
    expect(item).not.toHaveProperty("prompt")
    expect(JSON.stringify(item)).not.toContain("# Build Prompt:")
    expect(getRecordings).toHaveBeenCalledExactlyOnceWith()
  })

  it("does not publish invalid counts or replace unavailable counts with zero", async () => {
    vi.mocked(getRecordings).mockResolvedValue([
      { ...allRecordings[0], view_count: -1, vote_count: Infinity },
    ])
    expect(await data("fetch", { id: firstId })).toMatchObject({
      view_count: null,
      vote_count: null,
    })
    expect(await data("fetch", { id: secondId })).toMatchObject({
      view_count: null,
      vote_count: null,
    })
  })

  it("serves local data without disclosing a count service error", async () => {
    vi.mocked(getRecordings).mockRejectedValue(new Error("private diagnostic"))
    const response = await call("fetch", { id: firstId })
    expect(response.structuredContent).toMatchObject({
      id: firstId,
      view_count: null,
      vote_count: null,
    })
    expect(JSON.stringify(response)).not.toContain("private diagnostic")
  })

  it("distinguishes an unknown Recording from invalid input", async () => {
    const reply = await call("fetch", { id: "0".repeat(26) })
    expect(reply.isError).toBe(true)
    expect(reply.structuredContent.error).toMatchObject({
      code: "RECORDING_NOT_FOUND",
      message: expect.stringContaining("search"),
    })
    expect(reply.content[0].text).toContain("search")
    for (const [tool, args] of [
      ["fetch", { id: "invalid" }],
      ["fetch", { id: firstId, extra: true }],
      ["list_categories", { extra: 1 }],
      ["search", { query: " " }],
      ["search", { query: "x".repeat(201) }],
      ["search", { query: "drawer", tag: 1 }],
    ] as const)
      expect((await call(tool, args)).isError).toBe(true)
    expect(getRecordings).not.toHaveBeenCalled()
  })

  it("ranks caption hits above tag synonyms and returns a rich snippet", async () => {
    const args = { query: "drawer", tag: "test-synonym" }
    const { results } = await data("search", args)
    expect(results.map((row: { id: string }) => row.id)).toEqual([
      secondId,
      firstId,
    ])
    expect(results[1]).toMatchObject({
      id: firstId,
      caption: "Bottom Sheet",
      contributor: "William Candillon",
      category: "Accordions",
      description: "A panel expands on contact.",
      tags: expect.arrayContaining(["drawer"]),
      demoUrl: expect.any(String),
      posterUrl: expect.any(String),
      pageUrl: expect.any(String),
      source: allRecordings[0].source,
      vote_count: 3,
      view_count: 14,
    })
    expect(results[1]).not.toHaveProperty("demoPath")
    expect(getRecordings).toHaveBeenCalledTimes(1)
  })

  it("matches all words across enriched fields and applies each exact filter", async () => {
    const filters = { tag: "test-batch" }
    expect(
      await searchIds(
        "PINCH fixture-library contact morph accordion candillon",
        filters
      )
    ).toEqual([firstId])
    expect(
      await searchIds("drawer", { contributor: "William Candillon" })
    ).toContain(firstId)
    expect(await searchIds("drawer", { contributor: "William" })).not.toContain(
      firstId
    )
    expect(await searchIds("drawer", { category: "Misc" })).not.toContain(
      firstId
    )
    expect(
      await searchIds("drawer", {
        category: "accordions",
        tag: "pull-to-refresh",
      })
    ).toEqual([firstId])
    expect(await searchIds("drawer", { tag: "pull" })).not.toContain(firstId)
  })

  it("matches both spellings of hyphenated keywords in tags and prose", async () => {
    const hyphenated = await searchIds("pull-to-refresh", { tag: "test-batch" })
    expect(hyphenated).toHaveLength(2)
    expect(hyphenated).toContain(firstId)
    expect(await searchIds("pull to refresh", { tag: "test-batch" })).toEqual(
      hyphenated
    )
  })

  it("breaks ties by id before applying the ten-result cap", async () => {
    const expected = allRecordings
      .slice(0, 15)
      .map((row) => row.id)
      .sort()
      .slice(0, 10)
    expect(await searchIds("test-batch")).toEqual(expected)
    expect(await searchIds("test-batch")).toEqual(expected)
  })

  it("returns an empty list without reading counts on a miss", async () => {
    expect(await searchIds("drawer nonexistentkeyword")).toEqual([])
    expect(getRecordings).not.toHaveBeenCalled()
  })

  it("returns Sticky Tabs as readable text with creator links", async () => {
    const reply = await call("search", { query: "Sticky Tabs" })
    const ids = reply.structuredContent.results.map(
      (row: { id: string }) => row.id
    )
    expect(ids).toContain("01JFP1B1WC9PPK3AAN8ZWYKPTY")
    expect(reply.content[0].text).toContain("Sticky Tabs")
    expect(reply.content[0].text).toContain(
      "A purple tab pill moves between three slots in a dark tab bar."
    )
    expect(reply.content[0].text).toContain(
      "Source: https://www.rnui.dev/recording/01JFP1B1WC9PPK3AAN8ZWYKPTY"
    )
    expect(reply.content[0].text).toContain(
      "Browse all other animations from the same creator: https://www.rnui.dev/products?contributor=Alireza%20Hadjar"
    )
    expect(reply.content[0].text).toContain("Creator: Alireza Hadjar")
    expect(reply.content[0].text).toContain(
      "GitHub: https://github.com/AlirezaHadjar"
    )
    expect(reply.content[0].text).toContain(
      "LinkedIn: https://www.linkedin.com/in/alireza-hadjar-526590197"
    )
    expect(reply.content[0].text).toContain(
      "Twitter: https://x.com/alireza_hadjar"
    )
  })
})
