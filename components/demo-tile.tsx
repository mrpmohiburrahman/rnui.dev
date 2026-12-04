"use client"

import type { Recording } from "@/data/recording"

import type { RecordingFacts } from "@/lib/analytics"
import { getCdnUrl } from "@/lib/cdn"
import { useDemoPlayback } from "@/hooks/use-demo-playback"

import { DemoError } from "./demo-error"
import { DemoToggle } from "./demo-toggle"

export function DemoTile({
  recording,
  facts,
  onRepoClick,
  className = "",
}: {
  recording: Recording
  facts: RecordingFacts
  onRepoClick: (e: React.MouseEvent) => void
  className?: string
}) {
  const {
    frame,
    mountVideo,
    videoProps,
    toggle,
    reduced,
    playing,
    hasPlayed,
    failure,
  } = useDemoPlayback(recording.demoPath, facts, "grid")
  const posterUrl = recording.posterPath?.trim()
    ? getCdnUrl(recording.posterPath)
    : "/logo.png"

  return (
    <div
      ref={frame}
      data-testid="demo"
      data-playing={playing ? "" : undefined}
      className={`tile-media relative aspect-[1206/2622] rounded-tile overflow-hidden bg-plinth w-full ${className}`}
      style={{ "--tile-hue": recording.hue ?? 175 } as React.CSSProperties}
    >
      <div className="tile-wash" />
      <div className="tile-hatch" />
      <div className="tile-notch" />
      {failure ? (
        <DemoError reason={failure}>
          <a
            href={recording.source}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onRepoClick}
            className="text-[11.5px] font-medium text-[#08090C] bg-[#F1F2F4] px-[11px] py-[7px] rounded-[9px]"
          >
            Open repo <span aria-hidden>↗</span>
          </a>
        </DemoError>
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={posterUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover"
          />
          {mountVideo && (
            <video
              {...videoProps}
              loop
              aria-label={recording.caption}
              className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-160 ease-linear ${hasPlayed ? "opacity-100" : "opacity-0"}`}
            />
          )}
          {!(reduced && playing) && (
            <div
              aria-hidden
              className="state-chip font-mono text-[8.5px] tracking-[0.13em] px-[7px] py-1 rounded-[6px]"
            />
          )}
          <DemoToggle
            playing={playing}
            label={recording.caption}
            onToggle={toggle}
          />
        </>
      )}
      {recording.isNew && (
        <div
          aria-hidden
          className="absolute right-[10px] top-[10px] font-mono text-[8.5px] tracking-[0.13em] px-[7px] py-1 rounded-[6px] bg-new-bg text-new-fg"
        >
          NEW
        </div>
      )}
    </div>
  )
}
