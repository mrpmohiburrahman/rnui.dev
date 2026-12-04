"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react"

import { incrementViewCount } from "@/app/actions/increment-view-count"

export function countView(recordingId: string): void {
  void incrementViewCount(recordingId).catch(() => {})
}

type Observe = (
  frame: HTMLElement,
  report: (visible: boolean) => void
) => () => void
const PlaybackContext = createContext<Observe | null>(null)

export function usePlaybackOwner() {
  const observe = useContext(PlaybackContext)
  if (!observe) throw new Error("A Demo needs a PlaybackOwner.")
  return observe
}

type Frame = {
  intersects: boolean
  visible: boolean
  report: (visible: boolean) => void
}

/** One observer per surface. An open overlay suspends the catalogue, not the detail inside it. */
export function PlaybackOwner({
  suspended = false,
  children,
}: {
  suspended?: boolean
  children: ReactNode
}) {
  const frames = useRef(new Map<Element, Frame>())
  const observer = useRef<IntersectionObserver | null>(null)
  const suspendedRef = useRef(suspended)

  const update = useCallback((frame: Frame) => {
    const visible =
      frame.intersects && !suspendedRef.current && !document.hidden
    if (visible === frame.visible) return
    frame.visible = visible
    frame.report(visible)
  }, [])
  const updateAll = useCallback(() => frames.current.forEach(update), [update])

  useLayoutEffect(() => {
    suspendedRef.current = suspended
    updateAll()
  }, [suspended, updateAll])
  useEffect(() => {
    document.addEventListener("visibilitychange", updateAll)
    return () => document.removeEventListener("visibilitychange", updateAll)
  }, [updateAll])

  const observe = useCallback<Observe>(
    (el, report) => {
      observer.current ??= new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const frame = frames.current.get(entry.target)
            if (!frame) continue
            frame.intersects = entry.isIntersecting
            update(frame)
          }
        },
        { threshold: 0 }
      )
      frames.current.set(el, { intersects: false, visible: false, report })
      observer.current.observe(el)
      return () => {
        observer.current?.unobserve(el)
        frames.current.delete(el)
        if (!frames.current.size) {
          observer.current?.disconnect()
          observer.current = null
        }
      }
    },
    [update]
  )

  return (
    <PlaybackContext.Provider value={observe}>
      {children}
    </PlaybackContext.Provider>
  )
}
