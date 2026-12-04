"use client"

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type SyntheticEvent,
} from "react"
import { flushSync } from "react-dom"

import {
  demoLoadFailed,
  demoPlayed,
  demoWatched,
  type RecordingFacts,
  type Surface,
} from "@/lib/analytics"
import { getCdnUrl } from "@/lib/cdn"
import {
  countedThisSession,
  createPlayedWatcher,
  type PlayedWatcher,
} from "@/lib/view-signal"
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { countView, usePlaybackOwner } from "@/components/playback-owner"

const reasons: Record<number, string> = {
  1: "aborted",
  2: "network",
  3: "decode",
  4: "unsupported",
}
type Trigger = "click" | "autoplay"

/** Use one instance per Recording. Only a user gesture releases a manual pause or a blocked play. */
export function useDemoPlayback(
  path: string,
  facts: RecordingFacts,
  surface: Surface
) {
  const observe = usePlaybackOwner()
  const reduced = usePrefersReducedMotion()
  const [manualMount, setManualMount] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [hasPlayed, setHasPlayed] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement | null>(null)
  const visible = useRef(false)
  const held = useRef(false)
  const requested = useRef(false)
  const attempt = useRef(0)
  const trigger = useRef<Trigger>("autoplay")
  const announced = useRef(false)
  const watched = useRef(false)
  const watcher = useRef<PlayedWatcher | null>(null)
  const src = getCdnUrl(path)

  const stop = useCallback(() => {
    ++attempt.current // Ignore rejection from a play that this pause interrupted.
    const el = video.current
    const shouldPause = el && (requested.current || !el.paused)
    requested.current = false
    if (shouldPause) el.pause()
    setPlaying(false)
  }, [])

  const start = useCallback((why: Trigger) => {
    const el = video.current
    if (!el || !visible.current || document.hidden) return
    if (
      why === "autoplay" &&
      (requested.current ||
        held.current ||
        matchMedia("(prefers-reduced-motion: reduce)").matches)
    )
      return
    held.current = false
    requested.current = true
    trigger.current = why
    // Set the live properties before play(), including for a newly mounted iOS video.
    el.defaultMuted = el.muted = el.playsInline = true
    const id = ++attempt.current
    void el.play().catch(() => {
      if (attempt.current !== id) return
      requested.current = false
      held.current = true
      setPlaying(false)
    })
  }, [])

  const attach = useCallback(
    (el: HTMLVideoElement | null) => {
      if (!el) return
      video.current = el
      return () => {
        stop()
        setHasPlayed(false)
        video.current = null
      }
    },
    [stop]
  )

  useLayoutEffect(() => {
    const release = observe(frame.current!, (on) => {
      visible.current = on
      if (on) start("autoplay")
      else stop()
    })
    return () => {
      release()
      visible.current = false
    }
  }, [observe, start, stop])

  useLayoutEffect(() => {
    if (reduced) stop()
    else start("autoplay")
  }, [reduced, start, stop])

  const toggle = () => {
    if (playing) {
      held.current = true
      stop()
    } else {
      // Under reduced motion the server and client show only the poster. Mount the
      // video synchronously so play() still runs inside the original click.
      if (!video.current) flushSync(() => setManualMount(true))
      start("click")
    }
  }

  return {
    frame,
    toggle,
    playing,
    hasPlayed,
    failure,
    reduced,
    mountVideo: !failure && (!reduced || manualMount),
    videoProps: {
      ref: attach,
      src,
      muted: true,
      playsInline: true,
      preload: "none" as const,
      onPlaying: (e: SyntheticEvent<HTMLVideoElement>) => {
        // A queued media event can arrive after a scroll or a manual pause.
        if (!requested.current || e.currentTarget.paused) return
        setPlaying(true)
        setHasPlayed(true)
        if (announced.current) return
        announced.current = true
        demoPlayed(facts, surface, trigger.current)
      },
      onPause: (e: SyntheticEvent<HTMLVideoElement>) => {
        if (!e.currentTarget.paused) return
        // A device media control can also pause the video. Keep that choice.
        if (requested.current) {
          held.current = true
          requested.current = false
          ++attempt.current
        }
        setPlaying(false)
      },
      onEnded: () => {
        held.current = true
        stop()
      },
      onTimeUpdate: (e: SyntheticEvent<HTMLVideoElement>) => {
        if (watched.current || !visible.current || !requested.current) return
        watcher.current ??= createPlayedWatcher()
        if (!watcher.current(e.currentTarget.currentTime)) return
        watched.current = true
        demoWatched(facts, surface, trigger.current, watcher.current.seconds())
        if (surface === "grid" && !countedThisSession(facts.recording_id))
          countView(facts.recording_id)
      },
      onError: (e: SyntheticEvent<HTMLVideoElement>) => {
        const error = e.currentTarget.error
        if (!error) return
        const reason = reasons[error.code] ?? "unknown"
        setFailure(reason)
        demoLoadFailed(path, reason, src)
      },
    },
  }
}
