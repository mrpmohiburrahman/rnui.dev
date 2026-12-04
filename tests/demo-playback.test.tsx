// @vitest-environment happy-dom
import { act } from "react"
import { allRecordings } from "@/data/catalogue"
import { createRoot, hydrateRoot, type Root } from "react-dom/client"
import { renderToString } from "react-dom/server"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import {
  demoLoadFailed,
  demoPlayed,
  demoWatched,
  recordingFacts,
} from "@/lib/analytics"
import { DemoTile } from "@/components/demo-tile"
import InteractiveVideo from "@/components/interactive-video"
import { PlaybackOwner } from "@/components/playback-owner"

vi.mock("@/app/actions/increment-view-count", () => ({
  incrementViewCount: vi.fn().mockResolvedValue(undefined),
}))
vi.mock("@/lib/analytics", async (original) => ({
  ...(await original<typeof import("@/lib/analytics")>()),
  demoLoadFailed: vi.fn(),
  demoPlayed: vi.fn(),
  demoWatched: vi.fn(),
}))

let root: Root
let host: HTMLElement
let reduced: MediaQueryList
let rejectPlay = false
const observers = new Map<Element, (visible: boolean) => void>()
const playing = new Set<HTMLMediaElement>()
const play = vi.fn(function (this: HTMLMediaElement) {
  if (rejectPlay)
    return Promise.reject(
      new DOMException("Autoplay blocked", "NotAllowedError")
    )
  playing.add(this)
  this.dispatchEvent(new Event("playing"))
  return Promise.resolve()
})

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  reduced = Object.assign(new EventTarget(), {
    matches: false,
  }) as MediaQueryList
  vi.stubGlobal("matchMedia", () => reduced)
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(
        private callback: (
          entries: Partial<IntersectionObserverEntry>[]
        ) => void
      ) {}
      observe(el: Element) {
        observers.set(el, (on) =>
          this.callback([
            { target: el, isIntersecting: on, intersectionRatio: Number(on) },
          ])
        )
      }
      unobserve(el: Element) {
        observers.delete(el)
      }
      disconnect() {
        /* Each ref releases its target. */
      }
    }
  )
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(
    function (this: HTMLMediaElement) {
      return !playing.has(this)
    }
  )
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play)
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (
    this: HTMLMediaElement
  ) {
    if (playing.delete(this)) this.dispatchEvent(new Event("pause"))
  })
  rejectPlay = false
  host = document.body.appendChild(document.createElement("div"))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  observers.clear()
  playing.clear()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})
const facts = recordingFacts(allRecordings[0])
const detail = (id = facts.recording_id) => (
  <InteractiveVideo src={`${id}.mp4`} facts={{ ...facts, recording_id: id }} />
)
const visible = async (value: boolean) =>
  act(async () => {
    for (const notify of observers.values()) notify(value)
  })
const control = () => host.querySelector("button")!
const setReduced = async (value: boolean) =>
  act(async () => {
    Object.defineProperty(reduced, "matches", { configurable: true, value })
    reduced.dispatchEvent(new Event("change"))
  })

it("plays all six visible tiles, pauses the background, and resumes only eligible tiles", async () => {
  const grid = (suspended: boolean) => (
    <PlaybackOwner suspended={suspended}>
      {allRecordings.slice(0, 6).map((r) => (
        <DemoTile
          key={r.id}
          recording={r}
          facts={recordingFacts(r)}
          onRepoClick={() => {}}
        />
      ))}
    </PlaybackOwner>
  )
  await act(async () => root.render(grid(false)))
  expect(play).not.toHaveBeenCalled()
  await visible(true)
  expect(playing.size).toBe(6)
  await act(async () => control().click())
  expect(playing.size).toBe(5)
  await act(async () => root.render(grid(true)))
  expect(playing.size).toBe(0)
  await act(async () => root.render(grid(false)))
  expect(playing.size).toBe(5)
  await visible(false)
  expect(playing.size).toBe(0)
})

it("starts the detail muted and inline on first visibility without native controls", async () => {
  await act(async () => root.render(detail()))
  expect(play).not.toHaveBeenCalled()
  await visible(true)
  const el = host.querySelector("video")!
  expect(playing.has(el)).toBe(true)
  expect(el.muted && el.playsInline && !el.controls).toBe(true)
  expect(demoPlayed).toHaveBeenCalledWith(facts, "detail", "autoplay")
  await visible(false)
  expect(playing.size).toBe(0)
  await visible(true)
  expect(playing.has(el)).toBe(true)
  expect(demoPlayed).toHaveBeenCalledTimes(1)
})

it("offers Play after a policy rejection and keeps a manual pause across visibility changes", async () => {
  rejectPlay = true
  await act(async () => root.render(detail()))
  await visible(true)
  expect(play).toHaveBeenCalledOnce()
  expect(control().getAttribute("aria-label")).toBe("Play video")
  expect(demoLoadFailed).not.toHaveBeenCalled()
  rejectPlay = false
  await act(async () => control().click())
  expect(control().getAttribute("aria-label")).toBe("Pause video")
  expect(demoPlayed).toHaveBeenCalledWith(facts, "detail", "click")
  const el = host.querySelector("video")!
  for (const time of [0, 1, 2.1]) {
    el.currentTime = time
    el.dispatchEvent(new Event("timeupdate"))
  }
  expect(demoWatched).toHaveBeenCalledWith(facts, "detail", "click", 2.1)
  await act(async () => control().click())
  await visible(false)
  await visible(true)
  expect(play).toHaveBeenCalledTimes(2)
  expect(host.querySelector("video")).toBe(el)
  expect(el.currentTime).toBe(2.1)
  await act(async () => root.render(detail("next")))
  await visible(true)
  expect(playing.size).toBe(1)
})

it("keeps a poster under reduced motion and permits a deliberate play in the click handler", async () => {
  await setReduced(true)
  await act(async () => root.render(detail()))
  await visible(true)
  expect(host.querySelector("video")).toBeNull()
  expect(play).not.toHaveBeenCalled()
  await act(async () => {
    control().click()
    expect(play).toHaveBeenCalledOnce()
  })
  expect(playing.size).toBe(1)
  await visible(false)
  await visible(true)
  expect(playing.size).toBe(0)
})

it.each([true, false])(
  "hydrates the poster without replacing it (reduced motion: %s)",
  async (reduce) => {
    await act(async () => root.unmount())
    await setReduced(reduce)
    host.innerHTML = renderToString(detail())
    const poster = host.querySelector("img")!
    expect(poster).not.toBeNull()
    expect(host.querySelector("video")).toBeNull()
    await act(async () => {
      root = hydrateRoot(host, detail())
    })
    expect(host.querySelector("img")).toBe(poster)
    expect(play).not.toHaveBeenCalled()
    await visible(true)
    expect(play).toHaveBeenCalledTimes(reduce ? 0 : 1)
    if (reduce) expect(host.querySelector("video")).toBeNull()
  }
)

it("pauses when motion preferences change, even in a stationary viewport", async () => {
  await act(async () => root.render(detail()))
  await visible(true)
  expect(playing.size).toBe(1)
  await setReduced(true)
  expect(playing.size).toBe(0)
  expect(host.querySelector("video")).toBeNull()
  expect(host.querySelector("img")).not.toBeNull()
  await setReduced(false)
  expect(playing.size).toBe(1)
})

it("retries a blocked tile only on a manual play and leaves other card clicks alone", async () => {
  const open = vi.fn()
  rejectPlay = true
  await act(async () =>
    root.render(
      <PlaybackOwner>
        <div onClick={open}>
          <DemoTile
            recording={allRecordings[0]}
            facts={facts}
            onRepoClick={() => {}}
          />
        </div>
      </PlaybackOwner>
    )
  )
  await visible(true)
  expect(play).toHaveBeenCalledOnce()
  expect(control().getAttribute("aria-label")).toBe(`Play ${facts.caption}`)
  await visible(false)
  await visible(true)
  expect(play).toHaveBeenCalledOnce()
  rejectPlay = false
  await act(async () => control().click())
  expect(playing.size).toBe(1)
  expect(control().getAttribute("aria-label")).toBe(`Pause ${facts.caption}`)
  expect(demoPlayed).toHaveBeenCalledWith(facts, "grid", "click")
  expect(open).not.toHaveBeenCalled()
  host.querySelector("video")!.click()
  expect(open).toHaveBeenCalledOnce()
})

it("honors a center click while the browser still has a pending autoplay request", async () => {
  let reject!: (error: Error) => void
  play.mockImplementationOnce(
    () =>
      new Promise<void>((_, fail) => {
        reject = fail
      })
  )
  await act(async () => root.render(detail()))
  await visible(true)
  expect(control().getAttribute("aria-label")).toBe("Play video")
  await act(async () => control().click())
  await act(async () => reject(new Error("Old request")))
  expect(play).toHaveBeenCalledTimes(2)
  expect(playing.size).toBe(1)
  expect(demoPlayed).toHaveBeenCalledWith(facts, "detail", "click")
})

it("keeps both a tile and its sibling detail still until the visitor chooses a center button", async () => {
  await setReduced(true)
  await act(async () =>
    root.render(
      <>
        <PlaybackOwner>
          <DemoTile
            recording={allRecordings[0]}
            facts={facts}
            onRepoClick={() => {}}
          />
        </PlaybackOwner>
        {detail()}
      </>
    )
  )
  await visible(true)
  expect(host.querySelectorAll("video")).toHaveLength(0)
  expect(play).not.toHaveBeenCalled()
  await act(async () => control().click())
  expect(playing.size).toBe(1)
  expect(demoPlayed).toHaveBeenCalledWith(facts, "grid", "click")
  await visible(false)
  await visible(true)
  expect(playing.size).toBe(0)
  expect(host.querySelectorAll("video")).toHaveLength(1)
})

it("ignores an old play rejection after a fast scroll", async () => {
  let reject!: (error: Error) => void
  play.mockImplementationOnce(
    () =>
      new Promise<void>((_, fail) => {
        reject = fail
      })
  )
  await act(async () => root.render(detail()))
  await visible(true)
  await visible(false)
  await visible(true)
  await act(async () => reject(new Error("The pause interrupted play.")))
  expect(control().getAttribute("aria-label")).toBe("Pause video")
  await visible(false)
  await visible(true)
  expect(playing.size).toBe(1)
})

it("stops in a hidden tab and resumes on return", async () => {
  let hidden = false
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden)
  await act(async () => root.render(detail()))
  await visible(true)
  expect(playing.size).toBe(1)
  hidden = true
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"))
  })
  expect(playing.size).toBe(0)
  hidden = false
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"))
  })
  expect(playing.size).toBe(1)
})
