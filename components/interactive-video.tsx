"use client"

import type { RecordingFacts } from "@/lib/analytics"
import { getCdnUrl } from "@/lib/cdn"
import { useDemoPlayback } from "@/hooks/use-demo-playback"

import { DemoError } from "./demo-error"
import { DemoToggle } from "./demo-toggle"
import { PlaybackOwner } from "./playback-owner"

interface InteractiveVideoProps {
  src: string
  facts: RecordingFacts
  caption?: string
  poster?: string
  className?: string
  loop?: boolean
}

function DetailVideo({
  src,
  facts,
  caption,
  poster,
  className = "",
  loop = false,
}: InteractiveVideoProps) {
  const { frame, videoProps, mountVideo, toggle, playing, hasPlayed, failure } =
    useDemoPlayback(src, facts, "detail")
  const posterUrl = poster?.trim() ? getCdnUrl(poster) : "/logo.png"
  return (
    <div ref={frame} className={`relative ${className}`}>
      {failure ? (
        <DemoError reason={failure} />
      ) : (
        <>
          {(!hasPlayed || !mountVideo) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={posterUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-contain"
            />
          )}
          {mountVideo && (
            <video
              {...videoProps}
              loop={loop}
              aria-label={caption ?? facts.caption}
              className={`absolute inset-0 h-full w-full object-contain ${hasPlayed ? "" : "opacity-0"}`}
            />
          )}
          <DemoToggle playing={playing} onToggle={toggle} />
        </>
      )}
    </div>
  )
}

// A detail owns its visibility even when the catalogue behind it is suspended.
export default function InteractiveVideo(props: InteractiveVideoProps) {
  return (
    <PlaybackOwner>
      <DetailVideo
        key={`${props.facts.recording_id}:${props.src}`}
        {...props}
      />
    </PlaybackOwner>
  )
}
