import { expect, test, type Page } from "@playwright/test"

async function checkRow(page: Page) {
  const name = page.locator("#demo-filename")
  const control = page
    .locator('label[for="demo"]')
    .filter({ has: page.locator('input[type="file"]') })
  await control.scrollIntoViewIfNeeded()
  const [text, button] = await Promise.all([
    name.boundingBox(),
    control.boundingBox(),
  ])
  expect(text).not.toBeNull()
  expect(button).not.toBeNull()
  expect(text!.x + text!.width).toBeLessThanOrEqual(button!.x)
  expect(
    Math.abs(text!.y + text!.height / 2 - button!.y - button!.height / 2)
  ).toBeLessThanOrEqual(1)
  expect(button!.x + button!.width).toBeLessThanOrEqual(
    page.viewportSize()!.width
  )
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 320, height: 640 },
]) {
  test(`keeps the file action beside the filename at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.goto("/submit")
    const picker = page.locator("#demo")
    const name = page.locator("#demo-filename")
    const remove = page.getByRole("button", { name: "REMOVE", exact: true })
    await expect(picker).toHaveAccessibleName(/demo.*choose file/i)
    await expect(name).toHaveText("No file selected")
    await checkRow(page)

    // The size limit stops compression, so this layout test needs no external service.
    const file = {
      name: `${"demo-long-name-".repeat(8)}.mp4`,
      mimeType: "video/mp4",
      buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
    }
    const chooser = page.waitForEvent("filechooser")
    await picker.focus()
    await picker.press("Enter")
    await (await chooser).setFiles(file)
    await expect(name).toHaveText(file.name)
    await expect(picker).toHaveAccessibleName(/demo.*change file/i)
    await expect(picker).toHaveAccessibleDescription(/at most 5 MB/)
    await checkRow(page)
    await remove.click()
    await expect(name).toHaveText("No file selected")
    await expect(picker).toHaveValue("")
    await expect(picker).toBeFocused()
    await picker.setInputFiles(file)
    await expect(name).toHaveText(file.name)
    await expect(page.getByRole("button", { name: "Send it" })).toBeDisabled()
  })
}
