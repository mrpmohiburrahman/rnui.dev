import { mergeCounts } from "@/data/recording"

import type { CountsByRecording } from "@/lib/counters"

let pending: Promise<CountsByRecording> | undefined
let expires = 0
export function liveCounts(): Promise<CountsByRecording> {
  if (typeof window === "undefined") return Promise.resolve({})
  if (!pending || Date.now() > expires) {
    expires = Date.now() + 60000
    pending = fetch("/api/counts")
      .then((response) => {
        if (!response.ok) throw Error("Counts unavailable.")
        return response.json()
      })
      .catch(() => {
        expires = 0
        return {}
      })
  }
  return pending
}
export async function getRecordings() {
  return mergeCounts(await liveCounts())
}
export async function getTopViewCount() {
  return Math.max(
    0,
    ...Object.values(await liveCounts()).map((c) => c.view_count || 0)
  )
}
