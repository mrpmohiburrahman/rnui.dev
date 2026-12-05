// lib/mcp/format.ts
//
// Human-readable text for MCP tool calls. structuredContent stays machine-readable.
// content text is what the model reads, so it uses the public catalogue wording:
// a numbered caption, the Description sentence, the Recording page as Source,
// a browse link for the Contributor, and the Contributor profile links.

import { SITE_ORIGIN } from "../site-origin"

export type FormattableRecording = {
  id: string
  caption: string
  description?: string | null
  contributor: string
  category: string
  tags?: string[]
  pageUrl: string
  demoUrl?: string
  view_count?: number | null
  vote_count?: number | null
  twitterId?: string
  linkedInId?: string
  githubId?: string
}

export function contributorBrowseUrl(contributor: string): string {
  return `${SITE_ORIGIN}/products?contributor=${encodeURIComponent(contributor)}`
}

export function githubUrl(githubId?: string): string | null {
  return githubId ? `https://github.com/${githubId}` : null
}

export function linkedInUrl(linkedInId?: string): string | null {
  return linkedInId ? `https://www.linkedin.com/in/${linkedInId}` : null
}

export function twitterUrl(twitterId?: string): string | null {
  return twitterId ? `https://x.com/${twitterId}` : null
}

function creatorBlock(recording: FormattableRecording): string[] {
  const lines = [`Creator: ${recording.contributor}`]
  const github = githubUrl(recording.githubId)
  const linkedin = linkedInUrl(recording.linkedInId)
  const twitter = twitterUrl(recording.twitterId)
  if (github) lines.push(`  GitHub: ${github}`)
  if (linkedin) lines.push(`  LinkedIn: ${linkedin}`)
  if (twitter) lines.push(`  Twitter: ${twitter}`)
  return lines
}

export function formatRecording(
  recording: FormattableRecording,
  index?: number
): string {
  const lines: string[] = []
  const heading =
    index === undefined
      ? recording.caption
      : `${index + 1}. ${recording.caption}`
  lines.push(heading)
  if (recording.description) lines.push(recording.description)
  lines.push(`Source: ${recording.pageUrl}`)
  lines.push(
    `Browse all other animations from the same creator: ${contributorBrowseUrl(recording.contributor)}`
  )
  lines.push(...creatorBlock(recording))
  return lines.join("\n")
}

export function formatSearchResults(
  recordings: FormattableRecording[]
): string {
  if (recordings.length === 0)
    return "No Recordings match. Try fewer words."
  return recordings.map((row, i) => formatRecording(row, i)).join("\n\n")
}

export function formatFetchResult(recording: FormattableRecording): string {
  const lines = [formatRecording(recording)]
  const extra: string[] = []
  extra.push(`Category: ${recording.category}`)
  if (recording.tags && recording.tags.length > 0)
    extra.push(`Tags: ${recording.tags.join(", ")}`)
  if (recording.demoUrl) extra.push(`Demo: ${recording.demoUrl}`)
  if (recording.view_count !== undefined && recording.view_count !== null)
    extra.push(`Views: ${recording.view_count}`)
  if (recording.vote_count !== undefined && recording.vote_count !== null)
    extra.push(`Votes: ${recording.vote_count}`)
  if (extra.length > 0) lines.push(extra.join("\n"))
  return lines.join("\n")
}

export function formatCategories(
  categories: { name: string; count: number }[]
): string {
  const lines = [`Categories (${categories.length}):`]
  for (const row of categories) lines.push(`- ${row.name} (${row.count})`)
  return lines.join("\n")
}

export function formatContributors(
  contributors: { name: string; count: number }[]
): string {
  const lines = [`Contributors (${contributors.length}):`]
  for (const row of contributors) lines.push(`- ${row.name} (${row.count})`)
  return lines.join("\n")
}
