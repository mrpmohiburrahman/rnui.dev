import { chromium, expect } from "@playwright/test"

const site = process.argv[2] ?? "https://www.rnui.dev"
const browser = await chromium.launch({ channel: "chrome", headless: true })
try {
  const page = await browser.newPage({
    baseURL: site,
    viewport: { width: 1440, height: 1000 },
  })
  const errors = []
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 140)))
  await page.route("**/*", (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (
      url.hostname.endsWith("posthog.com") ||
      url.hostname.includes("cloudflareinsights")
    )
      return route.abort()
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method())) {
      if (url.pathname === "/api/counts") return route.fulfill({ status: 204 })
      return route.abort()
    }
    return route.continue()
  })
  await page.goto("/", { waitUntil: "domcontentloaded" })
  const cards = page.locator('[data-testid="demo"]')
  await expect(cards.first()).toBeVisible({ timeout: 20000 })
  console.log("Home tiles:", await cards.count())
  const search = page
    .getByRole("textbox", { name: /Search \d+ recordings/i })
    .first()
  await search.fill("accordion")
  await expect(page).toHaveURL(/search=accordion/, {timeout: 20000})
  await expect(cards).toHaveCount(7, {timeout: 10000})
  await expect(cards.first()).toBeVisible()
  console.log("Search tiles:", await cards.count())
  await page.goto("/products?category=Buttons", {
    waitUntil: "domcontentloaded",
  })
  await expect(cards.first()).toBeVisible({ timeout: 15000 })
  console.log("Button tiles:", await cards.count())
  await page.goto("/recording/01JHCYVTTEX13MBTN0J187Z4EQ", {
    waitUntil: "domcontentloaded",
  })
  const video = page.locator("video").first()
  await expect(video).toBeAttached({ timeout: 15000 })
  await video.evaluate(async (v) => {
    v.muted = true
    await v.play()
  })
  await expect
    .poll(() => video.evaluate((v) => v.currentTime))
    .toBeGreaterThan(0)
  console.log("Video playback passed.")
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/?search=slider", { waitUntil: "domcontentloaded" })
  await expect(cards.first()).toBeVisible({ timeout: 15000 })
  console.log("Mobile tiles:", await cards.count())
  await page.goto("/submit", { waitUntil: "domcontentloaded" })
  await expect(page.locator("input[type=file]").first()).toBeAttached({
    timeout: 10000,
  })
  console.log("Submission form loaded.")
  expect(errors).toEqual([])
} finally {
  await browser.close()
}
