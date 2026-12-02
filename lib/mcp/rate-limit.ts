// lib/mcp/rate-limit.ts
//
// Best-effort per-instance fixed-window rate limiter for `/api/mcp`.
//
// Primary enforcement in production is the Vercel WAF rate-limit rule
// (see docs/mcp/README.md). This in-function limiter provides a zero-cost,
// zero-dependency safety net so over-limit requests receive structured HTTP 429
// responses even before or outside the dashboard WAF rule.

const DEFAULT_WINDOW_MS = 60_000
const DEFAULT_MAX_REQUESTS = 60
const MAX_TRACKED_KEYS = 5_000

type Bucket = {
  count: number
  resetAt: number
}

export type RateLimitDecision = {
  allowed: boolean
  limit: number
  remaining: number
  retryAfterSeconds: number
}

export type RateLimiter = {
  check(key: string, now?: number): RateLimitDecision
  reset(): void
}

/**
 * Extract the best available client IP from Vercel / proxy headers.
 * Falls back to a shared "unknown" bucket when no IP header is present.
 */
export function clientIpFromRequest(request: Request): string {
  const vercelIp = request.headers.get("x-vercel-forwarded-for")
  if (vercelIp) {
    const first = vercelIp.split(",")[0]?.trim()
    if (first) return first
  }

  const realIp = request.headers.get("x-real-ip")?.trim()
  if (realIp) return realIp

  const forwarded = request.headers.get("x-forwarded-for")
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim()
    if (first) return first
  }

  return "unknown"
}

export function createFixedWindowLimiter(options?: {
  windowMs?: number
  maxRequests?: number
}): RateLimiter {
  const windowMs = options?.windowMs ?? DEFAULT_WINDOW_MS
  const maxRequests = options?.maxRequests ?? DEFAULT_MAX_REQUESTS
  const buckets = new Map<string, Bucket>()

  function prune(now: number) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) {
        buckets.delete(key)
      }
    }
    if (buckets.size >= MAX_TRACKED_KEYS) {
      const oldestKey = buckets.keys().next().value
      if (oldestKey !== undefined) {
        buckets.delete(oldestKey)
      }
    }
  }

  return {
    check(key: string, now = Date.now()): RateLimitDecision {
      const existing = buckets.get(key)
      if (!existing || existing.resetAt <= now) {
        if (buckets.size >= MAX_TRACKED_KEYS) {
          prune(now)
        }
        const resetAt = now + windowMs
        buckets.set(key, { count: 1, resetAt })
        return {
          allowed: true,
          limit: maxRequests,
          remaining: Math.max(0, maxRequests - 1),
          retryAfterSeconds: Math.ceil(windowMs / 1000),
        }
      }

      if (existing.count >= maxRequests) {
        return {
          allowed: false,
          limit: maxRequests,
          remaining: 0,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((existing.resetAt - now) / 1000)
          ),
        }
      }

      existing.count += 1
      return {
        allowed: true,
        limit: maxRequests,
        remaining: Math.max(0, maxRequests - existing.count),
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((existing.resetAt - now) / 1000)
        ),
      }
    },

    reset() {
      buckets.clear()
    },
  }
}

export const mcpRateLimiter = createFixedWindowLimiter()
