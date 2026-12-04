import { describe, expect, it } from "vitest"

import { contributorInitials } from "@/lib/contributor-initials"

describe("contributorInitials", () => {
  it("takes the first letter of the first two alphabetic words", () => {
    expect(contributorInitials("Thomino")).toBe("T")
    expect(contributorInitials("Daehyeon Mun (文…)")).toBe("DM")
    expect(contributorInitials("Enzo Manuel Mangano (Reactiive)")).toBe("EM")
  })

  it("skips words that do not begin with a letter", () => {
    expect(contributorInitials("Epicode | 0xV")).toBe("E")
  })
})
