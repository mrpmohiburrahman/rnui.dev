"use client"

import { useRef, useState } from "react"
import { Check, Copy } from "lucide-react"

export function CopyPrompt({ prompt }: { prompt: string }) {
  const text = useRef<HTMLPreElement>(null)
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle")

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt)
      setStatus("copied")
    } catch {
      const selection = window.getSelection()
      if (selection && text.current) {
        const range = document.createRange()
        range.selectNodeContents(text.current)
        selection.removeAllRanges()
        selection.addRange(range)
      }
      setStatus("manual")
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-field">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2 sm:px-5">
        <span className="font-mono text-[11px] uppercase tracking-widest text-t2">
          Setup prompt
        </span>
        <button
          type="button"
          onClick={copyPrompt}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-chip border border-line bg-canvas px-3 text-sm font-medium text-t1 hover:border-acc focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc"
        >
          {status === "copied" ? (
            <Check aria-hidden="true" size={15} />
          ) : (
            <Copy aria-hidden="true" size={15} />
          )}
          {status === "copied" ? "Copied" : "Copy prompt"}
        </button>
      </div>
      <pre
        ref={text}
        className="whitespace-pre-wrap break-words px-4 py-5 font-mono text-[13px] leading-6 text-t1 sm:px-5"
      >
        {prompt}
      </pre>
      <p
        role="status"
        className={
          status === "manual" ? "px-4 pb-4 text-sm text-t2 sm:px-5" : "sr-only"
        }
      >
        {status === "copied" && "The setup prompt is on your clipboard."}
        {status === "manual" &&
          "Clipboard access is unavailable. Copy the prompt manually."}
      </p>
    </div>
  )
}
