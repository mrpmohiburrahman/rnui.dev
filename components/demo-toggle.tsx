import { PauseIcon, PlayIcon } from "lucide-react"

export function DemoToggle({
  playing,
  label = "video",
  onToggle,
}: {
  playing: boolean
  label?: string
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      aria-label={`${playing ? "Pause" : "Play"} ${label}`}
      onClick={(e) => {
        // The rest of a catalogue card still opens its Recording.
        e.stopPropagation()
        onToggle()
      }}
      className={`absolute left-1/2 top-1/2 grid size-12 -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-black/70 text-white focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-acc focus-visible:outline-offset-2 ${playing ? "opacity-0 focus-visible:opacity-100" : ""}`}
    >
      {playing ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />}
    </button>
  )
}
