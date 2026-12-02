import type { Recording } from "../../data/recording"

export type SearchInput = {
  query: string
  category?: string
  tag?: string
  contributor?: string
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[-\s]+/g, " ")
    .trim()
}

/** Match every keyword, even when different fields contain the words. */
export function searchRecordings(
  recordings: readonly Recording[],
  input: SearchInput
): Recording[] {
  const query = normalize(input.query)
  if (!query) return []
  const words = [...new Set(query.split(" "))]
  const category = input.category && normalize(input.category)
  const tag = input.tag && normalize(input.tag)
  const contributor = input.contributor?.trim().toLowerCase()

  const matches = []
  for (const recording of recordings) {
    if (category && normalize(recording.category) !== category) continue
    if (contributor && recording.contributor.toLowerCase() !== contributor)
      continue
    const tags = (recording.tags ?? []).map(normalize)
    if (tag && !tags.includes(tag)) continue

    const title = [recording.caption, recording.category]
      .map(normalize)
      .join("\n")
    const detail = [...tags, normalize(recording.description ?? "")].join("\n")
    const rest = [
      recording.contributor,
      ...(Array.isArray(recording.libraries) ? recording.libraries : []),
      ...(recording.motion ?? []),
      ...(recording.interactions ?? []),
    ]
      .map(normalize)
      .join("\n")
    const text = [title, detail, rest].join("\n")
    if (words.every((word) => text.includes(word))) {
      matches.push({
        recording,
        titleHits: words.filter((word) => title.includes(word)).length,
        detailHits: words.filter((word) => detail.includes(word)).length,
      })
    }
  }
  // Counts change between calls. Rank only by catalogue fields and the stable id.
  return matches
    .sort(
      (a, b) =>
        b.titleHits - a.titleHits ||
        b.detailHits - a.detailHits ||
        a.recording.id.localeCompare(b.recording.id, "en")
    )
    .slice(0, 10)
    .map(({ recording }) => recording)
}
