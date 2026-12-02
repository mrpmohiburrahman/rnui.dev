import spdxIds from "spdx-license-ids/index.json"
import { describe, expect, it } from "vitest"

import { allRecordings } from "../data/catalogue"
import {
  CATEGORIES,
  CATEGORY_NAMES,
  LEGACY_REDIRECTS,
} from "../data/categories"
import { CORE_TAGS, INTERACTIONS, MOTION } from "../data/enrichment"
import type { Recording } from "../data/recording"
import { demoPathFor, narrow, posterPathFor } from "../lib/asset-path"
import { config as middlewareConfig } from "../middleware"

// The category directory is lowercase with no spaces, and basenames avoid
// anything needing percent-encoding. A space survives the local filesystem
// and 404s or 403s at the CDN, which is how four Bottom Sheets demos ended
// up pointing at a directory that has never existed.
//
// These patterns restate what lib/asset-path.ts already knows, and are
// deliberately not imported from it: a test that takes its expectation from
// the code under test can no longer catch that code being wrong. Do not merge
// the two. See docs/adr/0005-the-data-test-states-the-asset-path-rules-independently.md.
const DEMO_PATH = /^demo\/[a-z0-9_-]+\/[A-Za-z0-9._-]+\.mp4$/
const POSTER_PATH = /^thumbnails\/[a-z0-9_-]+\/[A-Za-z0-9._-]+\.avif$/

describe("catalog data integrity", () => {
  it("has items", () => {
    expect(allRecordings.length).toBeGreaterThan(0)
  })

  it("no duplicate IDs", () => {
    const ids = allRecordings.map((recording) => recording.id)
    const unique = new Set(ids)
    const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i)
    expect(duplicates, `duplicate IDs: ${duplicates.join(", ")}`).toHaveLength(
      0
    )
    expect(unique.size).toBe(ids.length)
  })

  it("all recordings have required fields", () => {
    const required = [
      "id",
      "caption",
      "demoPath",
      "posterPath",
      "contributor",
      "source",
      "category",
    ] as const
    for (const recording of allRecordings) {
      for (const field of required) {
        expect(
          recording[field],
          `${recording.id} missing field "${field}"`
        ).toBeTruthy()
      }
    }
  })

  // A Contributor's identity is the exact string in this field: it is the key
  // RECORDINGS_PER_CONTRIBUTOR counts under, the value `?contributor=` filters
  // on, and the text /contributors draws a row from. So `"Pushkar Tandon "` and
  // `"Pushkar Tandon"` are two people to every one of them — one person, two
  // rows, two addresses, two counts. Invisible in the data and invisible on the
  // rail, which shows the top four; the directory is the surface that prints
  // the lie. Guarded here rather than by trimming in the three derivations,
  // because a fourth reader would need a fourth trim (ADR-0005).
  it("no contributor name carries leading or trailing whitespace", () => {
    const padded = allRecordings
      .filter(
        (recording) => recording.contributor !== recording.contributor.trim()
      )
      .map((recording) => `${recording.id}: "${recording.contributor}"`)
    expect(
      padded,
      `contributor names with surrounding whitespace:\n${padded.join("\n")}`
    ).toHaveLength(0)
  })

  // The other half of the same property, and the half the submission form leans
  // on: the form suggests an existing name as a visitor types and adopts the
  // catalogue's spelling when the typed name means one of them. If two catalogue
  // names fold to the same person, that suggestion is ambiguous and which of the
  // two a visitor gets depends on array order. Nothing collides today; nothing
  // prevented it before this either.
  //
  // The fold is restated here rather than imported from lib/contributor-match.ts,
  // for ADR-0005's reason: a test that takes its expectation from the code under
  // test can no longer catch that code being wrong. lib/contributor-match.ts is
  // what the form runs; this is what the data must satisfy.
  it("no two contributor names fold to the same Contributor", () => {
    const fold = (name: string) =>
      name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase()

    const byFolded = new Map<string, string[]>()
    for (const name of new Set(allRecordings.map((r) => r.contributor))) {
      const folded = fold(name)
      byFolded.set(folded, [...(byFolded.get(folded) ?? []), name])
    }

    const collisions = [...byFolded.entries()]
      .filter(([, names]) => names.length > 1)
      .map(([folded, names]) => `"${folded}" <- ${names.join(" / ")}`)
    expect(
      collisions,
      `Contributor names that are one person to the form:\n${collisions.join("\n")}`
    ).toHaveLength(0)
  })

  it("all source URLs match https?://", () => {
    const bad = allRecordings.filter(
      (recording) => !recording.source.match(/^https?:\/\//)
    )
    expect(bad.map((b) => `${b.id}: ${b.source}`)).toHaveLength(0)
  })

  it("all IDs are non-empty strings", () => {
    const bad = allRecordings.filter(
      (recording) =>
        typeof recording.id !== "string" || recording.id.trim() === ""
    )
    expect(bad).toHaveLength(0)
  })
})

// These expectations do not derive from the vocabulary that authors edit (ADR-0005).
const interactions =
  "tap drag swipe scroll long-press pinch keyboard device-motion none".split(
    " "
  )
const motion =
  "fade slide scale rotate morph flip blur color-shift layout stagger parallax".split(
    " "
  )
const core =
  "gesture morph navigation 3d animation form-sheet glass webgpu menu stack tabs effect gallery popover sharing swift-ui tab-bar accessory blur buttons carousel colors context-menu footer game header iphone-duo live-activity module scroll search shaders skia slider text-input toast toolbar widgets zoom-transition".split(
    " "
  )
const enrichmentKeys = [
  "description",
  "tags",
  "libraries",
  "platform",
  "licence",
  "sourceRef",
  "interactions",
  "motion",
] as const
const label = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const packageName = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/
const licences = new Set<string>([...spdxIds, "unknown"])

function agreesWithSource(source: URL, ref: Recording["sourceRef"]): boolean {
  if (!["github.com", "gist.github.com"].includes(source.hostname))
    return ref === null
  if (!ref || ref.host !== source.hostname) return false
  const [owner, repo, kind, ...tail] = source.pathname
    .split("/")
    .filter(Boolean)
  if (ref.repo !== `${owner}/${repo}`) return false
  if (!kind) return ref.ref === null && ref.path === null
  if (kind === "tree" || kind === "blob") {
    return (
      !!ref.ref &&
      [ref.ref, ref.path].filter(Boolean).join("/") === tail.join("/")
    )
  }
  if (kind === "commits") return ref.ref === tail.join("/") && ref.path === null
  if (kind === "pull")
    return ref.ref === `refs/pull/${tail[0]}/head` && ref.path === null
  return false
}

describe("Recording enrichment", () => {
  it("documents the agreed vocabularies", () => {
    expect([...CORE_TAGS].sort()).toEqual([...core].sort())
    expect([...INTERACTIONS].sort()).toEqual([...interactions].sort())
    expect([...MOTION].sort()).toEqual([...motion].sort())
  })

  it("checks enriched Recordings without requiring changes to legacy data", () => {
    for (const r of allRecordings) {
      if (!enrichmentKeys.some((key) => key in r)) continue
      for (const key of enrichmentKeys)
        expect(r[key], `${r.id}: ${key}`).toBeDefined()
      expect(r.description, r.id).toMatch(/^[^.!?\n]+[.!?]$/)
      expect(
        r.description?.trim().split(/\s+/).length,
        r.id
      ).toBeLessThanOrEqual(25)
      const tags = r.tags ?? []
      expect(tags.length, r.id).toBeGreaterThanOrEqual(3)
      expect(tags.length, r.id).toBeLessThanOrEqual(6)
      expect(new Set(tags).size, r.id).toBe(tags.length)
      for (const tag of tags) expect(tag, r.id).toMatch(label)
      for (const [values, vocabulary] of [
        [r.interactions, interactions],
        [r.motion, motion],
      ] as const) {
        expect(Array.isArray(values), r.id).toBe(true)
        expect(new Set(values).size, r.id).toBe(values?.length)
        for (const value of values ?? [])
          expect(vocabulary, r.id).toContain(value)
      }
      if (r.interactions?.includes("none"))
        expect(r.interactions, r.id).toEqual(["none"])
      if (r.libraries !== "unknown") {
        expect(Array.isArray(r.libraries), r.id).toBe(true)
        expect(r.libraries?.length, r.id).toBeGreaterThan(0)
        for (const pkg of r.libraries ?? [])
          expect(pkg, r.id).toMatch(packageName)
      }
      expect(r.platform, r.id).toMatch(
        /^(?:unknown|(?:expo|bare-react-native)(?:-(?:ios|android))?)$/
      )
      expect(licences.has(r.licence ?? ""), `${r.id}: ${r.licence}`).toBe(true)
      expect(
        agreesWithSource(new URL(r.source), r.sourceRef),
        `${r.id}: ${r.source}`
      ).toBe(true)
      if (r.sourceRef === null) {
        expect([r.platform, r.licence, r.libraries], r.id).toEqual([
          "unknown",
          "unknown",
          "unknown",
        ])
      }
    }
  })
})

// The three fields `pnpm assets:measure` writes. Absent is legal — a Recording
// that has not been measured yet has none — but where a field is present it has
// to be sane: this is what catches a write-back that landed a value in the
// wrong object, or a hue formula that regressed.
describe("measured fields", () => {
  it("where present, durationMs, aspect and hue are in range", () => {
    const bad = allRecordings.flatMap((recording) => {
      const problems: string[] = []
      if (
        recording.durationMs !== undefined &&
        (!Number.isInteger(recording.durationMs) || recording.durationMs <= 0)
      ) {
        problems.push(
          `durationMs ${recording.durationMs} is not a positive integer`
        )
      }
      if (
        recording.aspect !== undefined &&
        (recording.aspect < 0.2 || recording.aspect > 5)
      ) {
        problems.push(`aspect ${recording.aspect} is outside [0.2, 5]`)
      }
      if (
        recording.hue !== undefined &&
        (!Number.isInteger(recording.hue) ||
          recording.hue < 0 ||
          recording.hue >= 360)
      ) {
        problems.push(`hue ${recording.hue} is outside [0, 360)`)
      }
      return problems.map((problem) => `${recording.id}: ${problem}`)
    })
    expect(
      bad,
      `out-of-range measured fields:\n${bad.join("\n")}`
    ).toHaveLength(0)
  })
})

// Asset paths are immutable: a path identifies specific bytes, never a Demo.
// See docs/adr/0003-asset-paths-are-immutable.md. Published Assets are written
// once, cached for a year and never overwritten, so a duplicated or
// mis-encoded path cannot be corrected after upload — it has to be caught here.
describe("asset paths", () => {
  const duplicatesBy = (field: "demoPath" | "posterPath") => {
    const seen = new Map<string, string[]>()
    for (const recording of allRecordings) {
      const path = recording[field]
      if (!path) continue
      seen.set(path, [...(seen.get(path) ?? []), recording.id])
    }
    return [...seen.entries()]
      .filter(([, ids]) => ids.length > 1)
      .map(([path, ids]) => `${path} <- ${ids.join(", ")}`)
  }

  it("no two recordings share a Demo path", () => {
    const dupes = duplicatesBy("demoPath")
    expect(dupes, `duplicate Demo paths:\n${dupes.join("\n")}`).toHaveLength(0)
  })

  it("no two recordings share a Poster path", () => {
    const dupes = duplicatesBy("posterPath")
    expect(dupes, `duplicate Poster paths:\n${dupes.join("\n")}`).toHaveLength(
      0
    )
  })

  // macOS stores filenames decomposed (NFD) while these strings are composed
  // (NFC). macOS is normalization-insensitive so the mismatch is invisible
  // locally, but byte-exact object storage 404s on it. This previously broke
  // 16 assets whose contributor's name contained "ś".
  it("all asset paths are printable ASCII", () => {
    const bad = allRecordings.flatMap((recording) =>
      [recording.demoPath, recording.posterPath]
        .filter((path) => path && !/^[\x20-\x7E]+$/.test(path))
        .map((path) => `${recording.id}: ${path}`)
    )
    expect(bad, `non-ASCII asset paths:\n${bad.join("\n")}`).toHaveLength(0)
  })

  it("all Demo paths are well-formed", () => {
    const bad = allRecordings
      .filter(
        (recording) => recording.demoPath && !DEMO_PATH.test(recording.demoPath)
      )
      .map((recording) => `${recording.id}: ${recording.demoPath}`)
    expect(bad, `malformed Demo paths:\n${bad.join("\n")}`).toHaveLength(0)
  })

  it("all Poster paths are well-formed", () => {
    const bad = allRecordings
      .filter(
        (recording) =>
          recording.posterPath && !POSTER_PATH.test(recording.posterPath)
      )
      .map((recording) => `${recording.id}: ${recording.posterPath}`)
    expect(bad, `malformed Poster paths:\n${bad.join("\n")}`).toHaveLength(0)
  })
})

it("exports every Recording with its original fields and four public URLs", async () => {
  const { readFile } = await import("node:fs/promises")
  const file = new URL("../public/catalogue.json", import.meta.url)
  const rows = JSON.parse(await readFile(file, "utf8"))
  const cdn = process.env.NEXT_PUBLIC_CDN_URL || "https://cdn.rnui.dev"

  expect(Array.isArray(rows)).toBe(true)
  expect(rows).toHaveLength(allRecordings.length)
  allRecordings.forEach((recording, index) => {
    const posterStem = recording.posterPath.slice(0, -".avif".length)
    expect(rows[index], recording.id).toStrictEqual({
      ...recording,
      demoUrl: `${cdn}/${recording.demoPath}`,
      posterUrl: `${cdn}/${recording.posterPath}`,
      pageUrl: `https://www.rnui.dev/recording/${encodeURIComponent(recording.id)}`,
      stillUrl: `${cdn}/${posterStem}.jpg`,
    })
  })
})

// The module that builds Asset paths, checked against the patterns above
// rather than against itself.
describe("asset path construction", () => {
  const base = "a_demo_by_someone"

  it.each(CATEGORY_NAMES)("builds a well-formed Demo path for %s", (name) => {
    expect(demoPathFor(name, base)).toMatch(DEMO_PATH)
  })

  it.each(CATEGORY_NAMES)(
    "derives a well-formed Poster path for %s",
    (name) => {
      expect(posterPathFor(demoPathFor(name, base))).toMatch(POSTER_PATH)
    }
  )

  it("a Poster differs from its Demo only in prefix and extension", () => {
    expect(posterPathFor("demo/buttons/split_button_hewad_mubariz.mp4")).toBe(
      "thumbnails/buttons/split_button_hewad_mubariz.avif"
    )
  })

  it("refuses to derive a Poster from anything that is not a Demo path", () => {
    expect(() =>
      posterPathFor("thumbnails/buttons/split_button.avif")
    ).toThrow()
    expect(() => posterPathFor("demo/buttons/split_button.mov")).toThrow()
  })

  // Every Recording in the catalogue already obeys the derivation, so a new one
  // that does not is a hand-typed path rather than a generated one.
  it("every Recording's Poster path is the derivation of its Demo path", () => {
    const bad = allRecordings
      .filter(
        (recording) =>
          recording.demoPath &&
          recording.posterPath &&
          posterPathFor(recording.demoPath) !== recording.posterPath
      )
      .map(
        (recording) =>
          `${recording.id}: ${recording.posterPath} — expected ${posterPathFor(recording.demoPath)}`
      )
    expect(
      bad,
      `Poster paths that are not derived from their Demo:\n${bad.join("\n")}`
    ).toHaveLength(0)
  })
})

// Which Assets a narrowed publish run touches. A pure function since ticket 04:
// the publish tool resolves the list here and hands it to the codec checker, so
// there is no second derivation left to disagree with it.
describe("narrowing a set of Asset paths", () => {
  const paths = [
    "demo/buttons/one.mp4",
    "demo/misc/two.mp4",
    "thumbnails/buttons/one.avif",
    "thumbnails/misc/two.avif",
  ]

  it("selects everything when no fragment is given", () => {
    expect(narrow(paths, [])).toEqual([
      "demo/buttons/one.mp4",
      "demo/misc/two.mp4",
      "thumbnails/buttons/one.avif",
      "thumbnails/misc/two.avif",
    ])
  })

  // The publish tool sorts what it gets back, and what it passes in is the
  // catalogue's own exported array.
  it("does not hand back the array it was given", () => {
    expect(narrow(paths, [])).not.toBe(paths)
  })

  it("selects both the Demo and the Poster directory of a Category", () => {
    expect(narrow(paths, ["misc"])).toEqual([
      "demo/misc/two.mp4",
      "thumbnails/misc/two.avif",
    ])
  })

  it("selects the union of several fragments", () => {
    expect(narrow(paths, ["misc", "buttons"])).toEqual(paths)
  })

  it("selects nothing when no path matches", () => {
    expect(narrow(paths, ["sliders"])).toEqual([])
  })
})

// The two lists a table cannot generate, because the framework requires both
// be written out statically: the catalogue merge and the middleware matcher.
// Forget the merge and the Category's Recordings vanish from the site with no
// error, no warning and nothing failing. These are the tests that make the
// silent failure loud.
describe("catalogue wiring", () => {
  const merged = new Set(allRecordings.map((recording) => recording.id))

  it.each(CATEGORY_NAMES)(
    "every Recording in %s reaches the merged catalogue",
    async (name) => {
      const row = CATEGORIES[name]
      const file = (await import(`../data/${row.file}.ts`)) as Record<
        string,
        Recording[] | undefined
      >
      const recordings = file[row.exportName]

      expect(
        recordings,
        `data/${row.file}.ts exports no "${row.exportName}"`
      ).toBeDefined()

      // An empty Category is legal: a row may exist before its first Recording does.
      const missing = (recordings ?? [])
        .filter((recording) => !merged.has(recording.id))
        .map((recording) => recording.id)
      expect(
        missing,
        `${name}: ${missing.length} Recordings in data/${row.file}.ts never reached data/catalogue.ts — ${missing.join(", ")}`
      ).toHaveLength(0)
    }
  )

  // The redirect map is generated from the table; the matcher beside it cannot
  // be, so it is checked here instead. See the comment in middleware.ts.
  it("the middleware matcher lists exactly the table's legacy paths", () => {
    expect([...middlewareConfig.matcher].sort()).toEqual(
      Object.keys(LEGACY_REDIRECTS).sort()
    )
  })
})
