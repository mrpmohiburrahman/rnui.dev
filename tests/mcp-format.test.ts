import { describe, expect, it } from "vitest"

import {
  formatFetchResult,
  formatRecording,
  formatSearchResults,
} from "../lib/mcp/format"

const sticky = {
  id: "01JFP1B1WC9PPK3AAN8ZWYKPTY",
  caption: "Sticky Tabs",
  description: "A purple tab pill moves between three slots in a dark tab bar.",
  contributor: "Alireza Hadjar",
  category: "Tab bars",
  tags: ["tabs", "tab-bar", "segmented", "pill", "indicator"],
  pageUrl:
    "https://www.rnui.dev/recording/01JFP1B1WC9PPK3AAN8ZWYKPTY",
  demoUrl: "https://cdn.rnui.dev/demo/tabbars/sticky_tabs_alireza_hadjar.mp4",
  view_count: 14,
  vote_count: 3,
  twitterId: "alireza_hadjar",
  linkedInId: "alireza-hadjar-526590197",
  githubId: "AlirezaHadjar",
}

describe("mcp format", () => {
  it("formats the Sticky Tabs example", () => {
    expect(formatRecording(sticky, 0)).toBe(
      [
        "1. Sticky Tabs",
        "A purple tab pill moves between three slots in a dark tab bar.",
        "Source: https://www.rnui.dev/recording/01JFP1B1WC9PPK3AAN8ZWYKPTY",
        "Browse all other animations from the same creator: https://www.rnui.dev/products?contributor=Alireza%20Hadjar",
        "Creator: Alireza Hadjar",
        "  GitHub: https://github.com/AlirezaHadjar",
        "  LinkedIn: https://www.linkedin.com/in/alireza-hadjar-526590197",
        "  Twitter: https://x.com/alireza_hadjar",
      ].join("\n")
    )
  })

  it("joins search results with a blank line", () => {
    const text = formatSearchResults([sticky, { ...sticky, id: "0".repeat(26) }])
    expect(text.split("\n\n")).toHaveLength(2)
    expect(text.startsWith("1. Sticky Tabs")).toBe(true)
  })

  it("omits missing description and profile links", () => {
    const text = formatRecording(
      {
        id: "0".repeat(26),
        caption: "Plain",
        contributor: "Nobody",
        category: "Misc",
        pageUrl: "https://www.rnui.dev/recording/00000000000000000000000000",
      },
      0
    )
    expect(text).toContain("1. Plain")
    expect(text).toContain("Creator: Nobody")
    expect(text).not.toContain("GitHub:")
  })

  it("adds category and counts to the fetch text", () => {
    const text = formatFetchResult(sticky)
    expect(text).toContain("Sticky Tabs")
    expect(text).toContain("Category: Tab bars")
    expect(text).toContain("Views: 14")
  })
})
