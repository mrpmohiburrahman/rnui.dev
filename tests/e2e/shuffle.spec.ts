import { expect, test } from "@playwright/test"

test("shuffle changes the order on each click and reload restores Recent", async ({
  page,
}) => {
  const cards = page.locator("[data-recording-id]")
  const order = () =>
    cards.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-recording-id"))
    )
  await page.goto("/products?category=Buttons")
  await expect(cards.nth(1)).toBeAttached()
  const recent = await order()

  await page.getByRole("button", { name: "MOST VIEWED", exact: true }).click()
  await expect(page).toHaveURL(/sort=top-viewed/)
  const viewed = await order()
  await page.getByRole("button", { name: "SHUFFLE", exact: true }).click()
  await expect(cards.first()).not.toHaveAttribute(
    "data-recording-id",
    viewed[0]!
  )
  const firstMix = await order()
  await page.getByRole("button", { name: /RESHUFFLE/ }).click()
  await expect(cards.first()).not.toHaveAttribute(
    "data-recording-id",
    firstMix[0]!
  )
  expect(await order()).toHaveLength(recent.length)
  await expect(page).toHaveURL(/\/products\?category=Buttons$/)

  await page.reload()
  await expect(
    page.getByRole("button", { name: "RECENT", exact: true })
  ).toHaveAttribute("aria-pressed", "true")
  expect(await order()).toEqual(recent)
})
