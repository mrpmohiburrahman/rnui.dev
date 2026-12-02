import { expect, test } from "@playwright/test"

for (const width of [320, 768, 1280]) {
  test(`the header opens the MCP guide at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/")

    const link = page
      .getByRole("navigation", { name: "Site", exact: true })
      .getByRole("link", { name: "MCP", exact: true })
    await expect(link).toBeVisible()
    await link.click()
    await expect(page).toHaveURL(/\/mcp$/)
    await expect(link).toHaveAttribute("aria-current", "page")
    await expect(
      page.getByRole("heading", { name: "Connect to rnui.dev with MCP" })
    ).toBeVisible()
    await expect(
      page.getByText("Streamable HTTP", { exact: true })
    ).toBeVisible()
    await page.getByText("Cursor", { exact: true }).click()
    await expect(
      page.getByText("Add this server to .cursor/mcp.json in your project.")
    ).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(width)
  })
}

test("the copy button copies the complete setup prompt", async ({
  context,
  page,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.goto("/mcp")

  const prompt = page
    .getByRole("region", { name: "Set up MCP with a prompt" })
    .locator("pre")
  await expect(prompt).toContainText("https://www.rnui.dev/api/mcp")
  await expect(prompt).toContainText("list_categories")
  await page.getByRole("button", { name: "Copy prompt" }).click()

  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    await prompt.textContent()
  )
})

test("the guide offers manual copy when the clipboard is unavailable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined })
  })
  await page.goto("/mcp")
  await page.getByRole("button", { name: "Copy prompt" }).click()

  await expect(
    page.getByText("Clipboard access is unavailable. Copy the prompt manually.")
  ).toBeVisible()
  expect(
    await page.evaluate(() => window.getSelection()?.toString())
  ).toContain("https://www.rnui.dev/api/mcp")
})
