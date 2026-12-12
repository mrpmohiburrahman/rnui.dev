import { NextResponse, type NextRequest } from "next/server"

import { createFixedWindowLimiter } from "@/lib/mcp/rate-limit"

const writes = createFixedWindowLimiter()
export function proxy(request: NextRequest) {
  const secret = process.env.RNUI_ORIGIN_SECRET
  if (!secret || request.headers.get("x-rnui-origin") !== secret)
    return new Response(null, { status: 403 })
  const headers = new Headers(request.headers)
  headers.delete("x-rnui-origin")
  const ip = headers.get("x-rnui-client") || "unknown"
  for (const key of ["x-real-ip", "x-vercel-forwarded-for", "x-forwarded-for"])
    headers.set(key, ip)
  if (request.method === "POST" && !writes.check(ip).allowed)
    return new Response(null, { status: 429 })
  return NextResponse.next({ request: { headers } })
}
export const config = { matcher: "/api/:path*" }
