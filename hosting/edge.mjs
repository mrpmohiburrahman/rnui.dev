// The Pages build supplies the list of public contributor names and card URLs.
const worker = {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname === "/products") {
      const params = url.searchParams
      if (params.has("author") && !params.has("contributor")) {
        params.set("contributor", params.get("author"))
        params.delete("author")
        return Response.redirect(url, 308)
      }
      const response = await env.ASSETS.fetch(request)
      const who = params.get("contributor")?.toLowerCase()
      const card = who && cards.find(([name]) => name.toLowerCase() === who)
      if (!card || !response.ok) return response
      const [name, image] = card
      const title = `${name} — rnui.dev`
      const description = `All animations by ${name} on rnui.dev.`
      return new HTMLRewriter()
        .on("title", { element: (e) => e.setInnerContent(title) })
        .on("meta", {
          element(e) {
            const key = e.getAttribute("property") || e.getAttribute("name")
            if (["og:image", "twitter:image"].includes(key))
              e.setAttribute("content", image)
            if (["og:title", "twitter:title"].includes(key))
              e.setAttribute("content", title)
            if (
              ["description", "og:description", "twitter:description"].includes(
                key
              )
            )
              e.setAttribute("content", description)
          },
        })
        .transform(response)
    }
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request)
    if (!env.RNUI_ORIGIN_SECRET) return new Response(null, { status: 503 })
    const origin = request.headers.get("Origin")
    if (
      origin &&
      origin !== url.origin &&
      origin !== "https://www.rnui.dev" &&
      origin !== "https://rnui.dev"
    )
      return new Response(null, { status: 403 })
    if (request.body) {
      const length = request.headers.get("content-length")
      const limit = url.pathname === "/api/submit" ? 6291456 : 1048576
      if (length && Number(length) > limit)
        return new Response("Request too large.", { status: 413 })
      if (!length && url.pathname !== "/api/mcp")
        return new Response("Missing request length.", { status: 411 })
    }
    const headers = new Headers()
    for (const key of [
      "accept",
      "authorization",
      "content-type",
      "origin",
      "user-agent",
      "mcp-session-id",
      "mcp-protocol-version",
      "last-event-id",
    ]) {
      if (request.headers.has(key)) headers.set(key, request.headers.get(key))
    }
    headers.set("x-rnui-origin", env.RNUI_ORIGIN_SECRET)
    headers.set(
      "x-rnui-client",
      request.headers.get("cf-connecting-ip") || "unknown"
    )
    url.hostname = "origin.rnui.dev"
    return fetch(url, {
      method: request.method,
      headers,
      body: request.body,
      redirect: "manual",
    })
  },
}

export default worker
