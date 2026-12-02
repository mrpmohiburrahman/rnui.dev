import { writeFileSync } from "node:fs"

import { allRecordings } from "../data/catalogue"
import { recordingUrls } from "../lib/mcp/urls"

const catalogue = allRecordings.map((recording) => ({
  ...recording,
  ...recordingUrls(recording),
}))

writeFileSync(
  new URL("../public/catalogue.json", import.meta.url),
  JSON.stringify(catalogue, null, 2) + "\n"
)

// Public llms-full.txt index: newest-first public metadata only.
// Never include private prompt files from data/prompts/.
const newestFirst = [...catalogue].sort((a, b) =>
  (b.created_at ?? "").localeCompare(a.created_at ?? "")
)

const llmsFullLines: string[] = [
  "# rnui.dev — Full Public Catalogue Index",
  "",
  `> ${newestFirst.length} React Native UI recordings across 18 categories.`,
  "> MCP endpoint: https://www.rnui.dev/api/mcp",
  "> Summary index: https://www.rnui.dev/llms.txt",
  "> Ready build prompts are available to signed-in human Readers on each recording page and are not included in public files.",
  "",
]

for (const item of newestFirst) {
  const libs = Array.isArray(item.libraries)
    ? item.libraries.join(", ")
    : item.libraries ?? "unknown"
  const tags = (item.tags ?? []).join(", ")
  llmsFullLines.push(`## ${item.caption} (${item.category})`)
  llmsFullLines.push(`- ID: ${item.id}`)
  llmsFullLines.push(`- Contributor: ${item.contributor}`)
  llmsFullLines.push(`- Page: ${item.pageUrl}`)
  llmsFullLines.push(`- Source: ${item.source}`)
  if (item.description) {
    llmsFullLines.push(`- Description: ${item.description}`)
  }
  if (tags) {
    llmsFullLines.push(`- Tags: ${tags}`)
  }
  llmsFullLines.push(`- Libraries: ${libs}`)
  llmsFullLines.push("")
}

writeFileSync(
  new URL("../public/llms-full.txt", import.meta.url),
  llmsFullLines.join("\n")
)
