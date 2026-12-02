import { describe, expect, it } from "vitest"

import { shuffledCopy } from "../lib/shuffled-copy"

describe("shuffledCopy", () => {
  it("keeps every item and changes the first item on each click", () => {
    const source = Object.freeze(["A", "B", "C", "D"])
    let previous: readonly string[] = source
    for (let i = 0; i < 100; i++) {
      const next = shuffledCopy(previous)
      expect(next[0]).not.toBe(previous[0])
      expect([...next].sort()).toEqual(source)
      previous = next
    }
  })

  it("handles short lists", () => {
    expect(shuffledCopy([])).toEqual([])
    expect(shuffledCopy([1])).toEqual([1])
    expect(shuffledCopy([1, 2])).toEqual([2, 1])
  })
})
