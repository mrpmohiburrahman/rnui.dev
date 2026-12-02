import type { Recording } from "../../data/recording"
import { getCdnUrl } from "../cdn"
import { SITE_ORIGIN } from "../site-origin"

// The public catalogue needs absolute URLs even when a local export has no CDN setting.
function assetUrl(path: string): string {
  return new URL(getCdnUrl(path), "https://cdn.rnui.dev").href
}

export function recordingUrls(recording: Recording) {
  return {
    demoUrl: assetUrl(recording.demoPath),
    posterUrl: assetUrl(recording.posterPath),
    pageUrl: `${SITE_ORIGIN}/recording/${encodeURIComponent(recording.id)}`,
    // ADR-0012 puts the JPEG beside its Poster, with the same filename stem.
    stillUrl: assetUrl(recording.posterPath.replace(/\.avif$/, ".jpg")),
  }
}
