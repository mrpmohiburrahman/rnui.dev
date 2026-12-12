import { readFileSync, writeFileSync } from "node:fs"

import { allRecordings } from "../data/catalogue"
import { LEGACY_REDIRECTS } from "../data/categories"
import { contributorCardUrl } from "../lib/og-contributor-url"
import { SITE_ORIGIN } from "../lib/site-origin"

const write = (name: string, text: string) =>
  writeFileSync("dist/pages/" + name, text)
const contributors = [...new Set(allRecordings.map((r) => r.contributor))].map(
  (name) => {
    const url = new URL(contributorCardUrl(name))
    return [name, SITE_ORIGIN + url.pathname + url.search]
  }
)
write(
  "_worker.js",
  `const cards = ${JSON.stringify(contributors)};\n` +
    readFileSync("hosting/edge.mjs", "utf8")
)
write(
  "_routes.json",
  JSON.stringify({ version: 1, include: ["/api/*", "/products"], exclude: [] })
)
write(
  "_redirects",
  Object.entries(LEGACY_REDIRECTS)
    .map(([slug, path]) => `${slug} ${path} 307`)
    .join("\n") + "\n/feedback /contactus 307\n"
)
write(
  "_headers",
  `/_next/static/*
  Cache-Control: public, max-age=31536000, immutable
https://:project.pages.dev/*
  X-Robots-Tag: noindex
`
)
