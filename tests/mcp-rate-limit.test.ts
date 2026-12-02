import { afterEach, describe, expect, it } from "vitest"

import { POST } from "../app/api/mcp/route"
import {
  clientIpFromRequest,
  createFixedWindowLimiter,
  mcpRateLimiter,
} from "../lib/mcp/rate-limit"

afterEach(() => {
  mcpRateLimiter.reset()
})

describe("MCP fixed-window rate limiter", () => {
  it("extracts client IP preferring x-vercel-forwarded-for, then x-real-ip, then x-forwarded-for", () => {
    expect(
      clientIpFromRequest(
        new Request("https://www.rnui.dev/api/mcp", {
          headers: {
            "x-vercel-forwarded-for": "203.0.113.10, 10.0.0.1",
            "x-real-ip": "198.51.100.2",
            "x-forwarded-for": "192.0.2.3",
          },
        })
      )
    ).toBe("203.0.113.10")

    expect(
      clientIpFromRequest(
        new Request("https://www.rnui.dev/api/mcp", {
          headers: { "x-real-ip": "198.51.100.2" },
        })
      )
    ).toBe("198.51.100.2")

    expect(
      clientIpFromRequest(
        new Request("https://www.rnui.dev/api/mcp", {
          headers: { "x-forwarded-for": "192.0.2.3, 192.0.2.4" },
        })
      )
    ).toBe("192.0.2.3")

    expect(
      clientIpFromRequest(new Request("https://www.rnui.dev/api/mcp"))
    ).toBe("unknown")
  })

  it("allows requests within the window, blocks over the cap, and resets after the window", () => {
    const limiter = createFixedWindowLimiter({
      windowMs: 60_000,
      maxRequests: 2,
    })

    const first = limiter.check("203.0.113.1", 1_000)
    expect(first).toEqual({
      allowed: true,
      limit: 2,
      remaining: 1,
      retryAfterSeconds: 60,
    })

    const second = limiter.check("203.0.113.1", 2_000)
    expect(second.allowed).toBe(true)
    expect(second.remaining).toBe(0)

    const blocked = limiter.check("203.0.113.1", 3_000)
    expect(blocked.allowed).toBe(false)
    expect(blocked.remaining).toBe(0)
    expect(blocked.retryAfterSeconds).toBe(58)

    // Another IP is tracked separately.
    const otherIp = limiter.check("203.0.113.2", 3_000)
    expect(otherIp.allowed).toBe(true)

    // After the 60s window passes, the first IP is allowed again.
    const afterReset = limiter.check("203.0.113.1", 61_001)
    expect(afterReset.allowed).toBe(true)
    expect(afterReset.remaining).toBe(1)
  })

  it("returns HTTP 429 with Retry-After from /api/mcp when an IP exceeds 60 requests in one minute", async () => {
    const makeReq = () =>
      new Request("https://www.rnui.dev/api/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "x-vercel-forwarded-for": "198.51.100.77",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
        }),
      })

    for (let i = 0; i < 60; i++) {
      const res = await POST(makeReq())
      expect(res.status).toBe(200)
    }

    const overLimit = await POST(makeReq())
    expect(overLimit.status).toBe(429)
    expect(overLimit.headers.get("cache-control")).toBe("no-store")
    expect(Number(overLimit.headers.get("retry-after"))).toBeGreaterThan(0)
    expect(overLimit.headers.get("x-ratelimit-limit")).toBe("60")
    expect(overLimit.headers.get("x-ratelimit-remaining")).toBe("0")
    const body = (await overLimit.json()) as {
      error: string
      retryAfterSeconds: number
    }
    expect(body.error).toMatch(/Rate limit exceeded/i)
    expect(body.retryAfterSeconds).toBeGreaterThan(0)
  })
})
