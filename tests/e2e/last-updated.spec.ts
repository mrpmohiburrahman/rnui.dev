import { expect, test } from "@playwright/test"

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  test(`the home page puts its update time beside the sort controls at ${viewport.width}px`, async ({
    browser,
  }) => {
    const page = await browser.newPage({ viewport, javaScriptEnabled: false })
    try {
      await page.goto("/")
      const stamp = page.locator("main time[datetime]")
      await expect(stamp).toHaveCount(1)
      await expect(stamp).toHaveText(/^Updated: .+/)
      await expect(page.locator("footer")).not.toContainText(
        /Updated:|STUDIO (LIGHT|DARK)|#F4F4F1|#0A0B0D/i
      )
      const shuffle = page.getByRole("button", { name: "SHUFFLE", exact: true })
      const timeBox = await stamp.boundingBox()
      const buttonBox = await shuffle.boundingBox()
      expect(timeBox).not.toBeNull()
      expect(buttonBox).not.toBeNull()
      if (viewport.width >= 768) {
        expect(timeBox!.x).toBeGreaterThan(buttonBox!.x + buttonBox!.width)
        expect(timeBox!.y).toBeLessThan(buttonBox!.y + buttonBox!.height)
      } else {
        expect(timeBox!.y).toBeGreaterThan(buttonBox!.y)
      }
    } finally {
      await page.close()
    }
  })
}
