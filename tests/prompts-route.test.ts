import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import {
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWK,
  type KeyInput,
} from "jose"
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import { GET } from "../app/api/prompts/[id]/route"
import { allRecordings } from "../data/catalogue"
import {
  isRecordingId,
  PROMPT_SECURITY_HEADERS,
  readRecordingPrompt,
} from "../lib/prompts"

const PROJECT_ID = "rnui-prompts-test"
const ISSUER = `https://securetoken.google.com/${PROJECT_ID}`
const JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
const D1_ACCOUNT = "acc-test-123"
const D1_DATABASE = "db-test-456"
const D1_TOKEN = "tok-test-789"
const D1_URL = `https://api.cloudflare.com/client/v4/accounts/${D1_ACCOUNT}/d1/database/${D1_DATABASE}/query`

const SAMPLE_PROMPT = [
  "# Build Prompt: Sample Demo",
  "",
  "## Goal",
  "Build the sample React Native component.",
  "",
  "## Deliverables",
  "Return the install command and component.",
].join("\n")

let privateKey!: KeyInput
let publicJwk!: JWK
let d1Rows: Array<{ markdown: string }> = []
let d1Fail = false
let lastD1Body: { sql?: string; params?: unknown[] } | null = null

beforeAll(async () => {
  const pair = await generateKeyPair("RS256")
  privateKey = pair.privateKey
  publicJwk = {
    ...(await exportJWK(pair.publicKey)),
    kid: "prompt-test-kid-1",
    alg: "RS256",
    use: "sig",
  }
})

beforeEach(() => {
  d1Rows = [{ markdown: SAMPLE_PROMPT }]
  d1Fail = false
  lastD1Body = null

  vi.stubEnv("FIREBASE_PROJECT_ID", PROJECT_ID)
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", D1_ACCOUNT)
  vi.stubEnv("CLOUDFLARE_D1_DATABASE_ID", D1_DATABASE)
  vi.stubEnv("CLOUDFLARE_D1_API_TOKEN", D1_TOKEN)

  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === JWKS_URL) {
        return new Response(JSON.stringify({ keys: [publicJwk] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      }
      if (url === D1_URL) {
        lastD1Body = JSON.parse(String(init?.body ?? "{}")) as {
          sql?: string
          params?: unknown[]
        }
        if (d1Fail) {
          return new Response(JSON.stringify({ success: false }), {
            status: 500,
            headers: { "content-type": "application/json" },
          })
        }
        return new Response(
          JSON.stringify({
            success: true,
            result: [{ success: true, results: d1Rows }],
          }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          }
        )
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })
  )
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function mintToken(subject: string, issuer = ISSUER): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({})
    .setProtectedHeader({ alg: "RS256", kid: "prompt-test-kid-1" })
    .setIssuer(issuer)
    .setAudience(PROJECT_ID)
    .setSubject(subject)
    .setIssuedAt(now - 10)
    .setExpirationTime(now + 3600)
    .sign(privateKey)
}

function expectSecurityHeaders(response: Response) {
  expect(response.headers.get("x-robots-tag")).toBe(
    PROMPT_SECURITY_HEADERS["X-Robots-Tag"]
  )
  expect(response.headers.get("cache-control")).toBe(
    PROMPT_SECURITY_HEADERS["Cache-Control"]
  )
  expect(response.headers.get("vary")).toBe("Authorization")
}

describe("GET /api/prompts/[id]", () => {
  const knownId = allRecordings[0].id

  it("rejects unauthenticated requests with 401 and strict anti-bot headers", async () => {
    const req = new Request(`https://www.rnui.dev/api/prompts/${knownId}`)
    const res = await GET(req, { params: Promise.resolve({ id: knownId }) })
    expect(res.status).toBe(401)
    expectSecurityHeaders(res)
    const body = await res.json()
    expect(body).toEqual({ message: "Sign in to view prompts." })
    expect(body).not.toHaveProperty("prompt")
    expect(lastD1Body).toBeNull()
  })

  it("rejects tokens from another issuer with 401", async () => {
    const badToken = await mintToken(
      "reader-1",
      "https://securetoken.google.com/other-project"
    )
    const req = new Request(`https://www.rnui.dev/api/prompts/${knownId}`, {
      headers: { Authorization: `Bearer ${badToken}` },
    })
    const res = await GET(req, { params: Promise.resolve({ id: knownId }) })
    expect(res.status).toBe(401)
    expectSecurityHeaders(res)
    expect(lastD1Body).toBeNull()
  })

  it("rejects malformed or path-traversal ids for authenticated callers with 400", async () => {
    const token = await mintToken("reader-1")
    for (const badId of [
      "../package.json",
      "short",
      "01m8qhvhqvvrr84cd7nz7qvjgr",
    ]) {
      expect(isRecordingId(badId)).toBe(false)
      const req = new Request(
        `https://www.rnui.dev/api/prompts/${encodeURIComponent(badId)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      )
      const res = await GET(req, { params: Promise.resolve({ id: badId }) })
      expect(res.status).toBe(400)
      expectSecurityHeaders(res)
    }
    expect(lastD1Body).toBeNull()
  })

  it("returns 404 for unknown 26-character Recording ids", async () => {
    const token = await mintToken("reader-1")
    const unknownId = "00000000000000000000000000"
    const req = new Request(`https://www.rnui.dev/api/prompts/${unknownId}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const res = await GET(req, { params: Promise.resolve({ id: unknownId }) })
    expect(res.status).toBe(404)
    expectSecurityHeaders(res)
    expect(lastD1Body).toBeNull()
  })

  it("reads prompt from Cloudflare D1 with parameterized SQL for signed-in Readers", async () => {
    const token = await mintToken("reader-1")
    const req = new Request(`https://www.rnui.dev/api/prompts/${knownId}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const res = await GET(req, { params: Promise.resolve({ id: knownId }) })
    expect(res.status).toBe(200)
    expectSecurityHeaders(res)
    const body = (await res.json()) as { id: string; prompt: string }
    expect(body.id).toBe(knownId)
    expect(body.prompt).toBe(SAMPLE_PROMPT)
    expect(lastD1Body).toEqual({
      sql: "SELECT markdown FROM prompts WHERE recording_id = ? LIMIT 1",
      params: [knownId],
    })
  })

  it("returns 404 when D1 has no row for a known Recording id", async () => {
    d1Rows = []
    const token = await mintToken("reader-1")
    const req = new Request(`https://www.rnui.dev/api/prompts/${knownId}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const res = await GET(req, { params: Promise.resolve({ id: knownId }) })
    expect(res.status).toBe(404)
    expectSecurityHeaders(res)
  })

  it("returns 500 when D1 fails without leaking error details", async () => {
    d1Fail = true
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      const token = await mintToken("reader-1")
      const req = new Request(`https://www.rnui.dev/api/prompts/${knownId}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const res = await GET(req, { params: Promise.resolve({ id: knownId }) })
      expect(res.status).toBe(500)
      expectSecurityHeaders(res)
      const body = await res.json()
      expect(body).toEqual({ message: "Could not load prompt. Try again." })
    } finally {
      errorSpy.mockRestore()
    }
  })

  it("fails closed in production when D1 credentials are missing", async () => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "")
    vi.stubEnv("CLOUDFLARE_D1_DATABASE_ID", "")
    vi.stubEnv("CLOUDFLARE_D1_API_TOKEN", "")
    await expect(readRecordingPrompt(knownId)).rejects.toThrow(
      /CLOUDFLARE_ACCOUNT_ID/
    )
  })

  it("falls back to local gitignored prompt files in development/test when present", async () => {
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "")
    vi.stubEnv("CLOUDFLARE_D1_DATABASE_ID", "")
    vi.stubEnv("CLOUDFLARE_D1_API_TOKEN", "")

    const localDir = path.join(process.cwd(), "data/prompts")
    if (!existsSync(localDir)) {
      // Fresh CI clones intentionally omit gitignored prompt files.
      expect(await readRecordingPrompt(knownId)).toBeNull()
      return
    }

    const missing: string[] = []
    for (const recording of allRecordings) {
      const prompt = await readRecordingPrompt(recording.id)
      if (!prompt || !prompt.includes("# Build Prompt:")) {
        missing.push(recording.id)
      }
    }
    expect(missing).toEqual([])
  })
})

describe("prompt bot and AI discovery isolation", () => {
  const publicDir = path.join(process.cwd(), "public")

  it("disallows /api/prompts/ in robots.txt", () => {
    const robots = readFileSync(path.join(publicDir, "robots.txt"), "utf8")
    expect(robots).toContain("Disallow: /api/prompts/")
  })

  it("keeps prompt text out of public catalogue.json, llms.txt, and llms-full.txt", () => {
    const catalogueRaw = readFileSync(
      path.join(publicDir, "catalogue.json"),
      "utf8"
    )
    const llms = readFileSync(path.join(publicDir, "llms.txt"), "utf8")
    const llmsFull = readFileSync(path.join(publicDir, "llms-full.txt"), "utf8")

    expect(catalogueRaw).not.toContain("# Build Prompt:")
    expect(llms).not.toContain("# Build Prompt:")
    expect(llmsFull).not.toContain("# Build Prompt:")

    const parsed = JSON.parse(catalogueRaw) as Array<Record<string, unknown>>
    expect(parsed).toHaveLength(allRecordings.length)
    for (const row of parsed) {
      expect(row).not.toHaveProperty("prompt")
    }
  })

  it("publishes valid MCP discovery metadata without prompt text", () => {
    const card = JSON.parse(
      readFileSync(path.join(publicDir, ".well-known/mcp/server.json"), "utf8")
    ) as { transport: { url: string }; tools: Array<{ name: string }> }
    expect(card.transport.url).toBe("https://www.rnui.dev/api/mcp")
    expect(card.tools.map((t) => t.name).sort()).toEqual([
      "fetch",
      "list_categories",
      "list_contributors",
      "search",
    ])
  })
})
