import type { ReactNode } from "react"

const labels: Record<string, string> = {
  aborted: "◺ PLAYBACK ABORTED",
  network: "◺ NETWORK FAILED",
  decode: "◺ DECODE FAILED",
  unsupported: "◺ FORMAT UNSUPPORTED",
}

export function DemoError({
  reason,
  children,
}: {
  reason: string
  children?: ReactNode
}) {
  return (
    <div
      role="alert"
      data-testid="demo-error"
      className="absolute inset-0 bg-[rgba(4,5,8,0.9)] flex flex-col items-center justify-center gap-[11px] p-[18px] text-center"
    >
      <div
        className="font-mono text-[9px] tracking-[0.14em] text-[#F5B3A4]"
        aria-hidden
      >
        {labels[reason] ?? "◺ PLAYBACK FAILED"}
      </div>
      <div className="text-xs leading-[1.45] text-[rgba(255,255,255,0.86)] text-pretty">
        This browser cannot play the recording. The source link is still
        available.
      </div>
      {children}
    </div>
  )
}
