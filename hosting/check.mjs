import assert from "node:assert/strict"

const origin = process.argv[2] ?? "https://www.rnui.dev"
const id = "01JHCYVTTEX13MBTN0J187Z4EQ"
async function check(path, status = 200, options = {}) {
  const response = await fetch(new URL(path, origin), {
    redirect: "manual",
    signal: AbortSignal.timeout(25000),
    ...options,
  })
  console.log(response.status, path)
  assert.equal(response.status, status, path)
  return response
}
const post = {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: "{}",
}
const checks = [
  async () => assert.match(await (await check("/")).text(), /React Native/),
  async () =>
    assert.match(
      await (await check("/recording/" + id)).text(),
      /SoftwareSourceCode/
    ),
  async () =>
    assert.match(
      await (await check("/products?contributor=William%20Candillon")).text(),
      /api\/og\/contributor/
    ),
  async () =>
    assert.match(
      (await check("/buttons", 307)).headers.get("location"),
      /products\?category=/
    ),
  async () =>
    assert.match(
      await (await check("/sitemap-0.xml")).text(),
      /www.rnui.dev\/recording\//
    ),
  async () =>
    assert.match(await (await check("/catalogue.json")).text(), new RegExp(id)),
  async () =>
    assert.equal(
      (await check("/api/og/contributor?name=William%20Candillon")).headers.get(
        "content-type"
      ),
      "image/png"
    ),
  async () =>
    assert.ok(
      Object.keys(await (await check("/api/counts")).json()).length > 400
    ),
  async () =>
    assert.match(
      (await check("/api/prompts/" + id, 401)).headers.get("cache-control"),
      /no-store/
    ),
  async () =>
    assert.match(
      (await check("/api/confirm-subscription", 307)).headers.get("location"),
      /www.rnui.dev\/subscribe\?confirmed=no/
    ),
  async () => check("/api/saved-demos", 401),
  async () => check("/api/reader-prefs", 401, post),
  async () => check("/api/subscribe", 400, post),
  async () => check("/api/counts", 400, post),
  async () => check("/api/submit", 400, post),
  async () => {
    const response = await check("/api/mcp", 200, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    })
    assert.match(await response.text(), /"tools"/)
  },
  async () =>
    check(
      "https://cdn.rnui.dev/demo/accordions/accordion_william_candillon.mp4",
      206,
      { headers: { range: "bytes=0-511" } }
    ),
  ...[
    "/aboutus",
    "/submit",
    "/subscribe",
    "/contributors",
    "/bookmarks",
    "/blog",
    "/mcp",
    "/contactus",
    "/robots.txt",
  ].map((p) => () => check(p)),
]
for (const test of checks) {
  try {
    await test()
  } catch (e) {
    console.error("Check failed:", e.message.slice(0, 125))
    process.exitCode = 1
  }
}
