import { createMcpHandler } from "mcp-handler"

import { clientIpFromRequest, mcpRateLimiter } from "@/lib/mcp/rate-limit"
import { catalogueCache, registerCatalogueTools } from "@/lib/mcp/tools"
import { SITE_ORIGIN } from "@/lib/site-origin"

export const runtime = "nodejs"

const serve = createMcpHandler(registerCatalogueTools, {
  serverInfo: { name: "dev.rnui/catalogue", version: "1.0.1" },
  cacheHints: {
    "tools/list": catalogueCache,
    "server/discover": catalogueCache,
  },
  maxSubscriptions: 0,
})

const origins = new Set([SITE_ORIGIN, "https://rnui.dev"])
if (process.env.NODE_ENV === "development") {
  origins.add("http://localhost:3000")
  origins.add("http://127.0.0.1:3000")
}

function handler(request: Request) {
  // Native clients omit Origin. Never trust Host or forwarded headers to approve a browser.
  const origin = request.headers.get("origin")
  if (origin !== null && !origins.has(origin)) {
    return Response.json(
      { error: "This origin cannot use the catalogue." },
      { status: 403 }
    )
  }

  // Best-effort per-instance safety net; primary enforcement is the Vercel WAF rule.
  const decision = mcpRateLimiter.check(clientIpFromRequest(request))
  if (!decision.allowed) {
    return Response.json(
      {
        error: "Rate limit exceeded. Try again later.",
        retryAfterSeconds: decision.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(decision.retryAfterSeconds),
          "X-RateLimit-Limit": String(decision.limit),
          "X-RateLimit-Remaining": "0",
        },
      }
    )
  }

  return serve(request)
}

export { handler as GET, handler as POST }
