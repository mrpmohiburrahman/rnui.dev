import { useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import type { Recording } from "@/data/recording"

import { sortChanged } from "@/lib/analytics"
import { shuffledCopy } from "@/lib/shuffled-copy"

export type SortType = "recent" | "top-voted" | "top-viewed"
export type DisplayOrder = SortType | "shuffled"

function writeSort(next: SortType) {
  const url = new URL(window.location.href)
  if (next === "recent") url.searchParams.delete("sort")
  else url.searchParams.set("sort", next)
  if (url.href !== window.location.href)
    window.history.replaceState(null, "", url)
}

export default function useSortedData(initialData: Recording[]) {
  const param = useSearchParams().get("sort")
  const urlSort: SortType =
    param === "top-voted" || param === "top-viewed" ? param : "recent"
  const [mix, setMix] = useState<{
    ranks: Map<string, number>
    count: number
  } | null>(null)
  const sort: DisplayOrder = mix && urlSort === "recent" ? "shuffled" : urlSort

  const sortedData = useMemo(() => {
    const sorted = [...initialData]
    if (sort === "shuffled" && mix) {
      // Use current records, not a snapshot of the old results or saved list.
      const rank = (r: Recording) => mix.ranks.get(r.id) ?? Infinity
      sorted.sort((a, b) => rank(a) - rank(b))
    } else if (sort === "top-voted") {
      sorted.sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0))
    } else if (sort === "top-viewed") {
      sorted.sort((a, b) => (b.view_count || 0) - (a.view_count || 0))
    }
    return sorted
  }, [initialData, sort, mix])

  function setSort(next: SortType) {
    setMix(null)
    sortChanged(next)
    writeSort(next)
  }

  function shuffle() {
    if (sortedData.length < 2) return
    const ranks = new Map(shuffledCopy(sortedData).map((r, i) => [r.id, i]))
    // The URL keeps filters and pagination, but reload must restore Recent.
    writeSort("recent")
    setMix({ ranks, count: (sort === "shuffled" ? mix!.count : 0) + 1 })
  }

  return {
    sortedData,
    sort,
    setSort,
    shuffle,
    shuffleCount: sort === "shuffled" ? mix!.count : 0,
  }
}
