"use client"

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react"

import { SUBMIT_ACTION } from "@/lib/turnstile-shared"

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string
      action: string
      "response-field": false
      callback: (token: string) => void
      "error-callback": () => boolean
      "expired-callback": () => void
      "timeout-callback": () => void
    }
  ) => string
  reset: (id: string) => void
  remove: (id: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const SCRIPT =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
let loading: Promise<TurnstileApi> | undefined

// Share a pending load across remounts, but never cache a failed load.
function loadApi(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (loading) return loading
  loading = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script")
    const finish = (api?: TurnstileApi) => {
      window.clearTimeout(timer)
      script.onload = null
      script.onerror = null
      if (api) resolve(api)
      else {
        script.remove()
        reject(new Error("The browser check did not load."))
      }
    }
    const timer = window.setTimeout(() => finish(), 15_000)
    script.src = SCRIPT
    script.async = true
    script.onload = () => finish(window.turnstile)
    script.onerror = () => finish()
    document.head.appendChild(script)
  }).finally(() => {
    loading = undefined
  })
  return loading
}

export type TurnstileHandle = { reset: () => void }

// The parent mounts the widget only after compression. Tokens are single-use.
export function TurnstileWidget({
  onToken,
  action = SUBMIT_ACTION,
  ref,
}: {
  onToken: (token: string) => void
  action?: string
  ref?: Ref<TurnstileHandle>
}) {
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()
  const container = useRef<HTMLDivElement>(null)
  const widget = useRef<{ api: TurnstileApi; id: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [problem, setProblem] = useState<"script" | "challenge" | null>(null)

  useEffect(() => {
    const el = container.current
    if (!sitekey || !el) return
    let active = true
    const failed = () => {
      if (active) {
        onToken("")
        setProblem("challenge")
      }
      return true
    }
    void loadApi().then(
      (api) => {
        if (!active) return
        try {
          const id = api.render(el, {
            sitekey,
            action,
            // The form sends the token itself. Do not copy it to a hidden DOM input.
            "response-field": false,
            callback: (token) => {
              if (!active) return
              setProblem(null)
              onToken(token)
            },
            "error-callback": failed,
            "expired-callback": failed,
            "timeout-callback": failed,
          })
          widget.current = { api, id }
        } catch {
          failed()
        }
      },
      () => {
        if (!active) return
        onToken("")
        setProblem("script")
      }
    )
    return () => {
      active = false
      const current = widget.current
      widget.current = null
      current?.api.remove(current.id)
    }
  }, [action, attempt, onToken, sitekey])

  const reset = useCallback(() => {
    onToken("")
    setProblem(null)
    const current = widget.current
    if (current) {
      try {
        current.api.reset(current.id)
        return
      } catch {
        // Replace a widget that the provider can no longer reset.
      }
    }
    setAttempt((n) => n + 1)
  }, [onToken])
  useImperativeHandle(ref, () => ({ reset }), [reset])

  if (!sitekey)
    return (
      <p role="status">The browser check is unavailable. Try again later.</p>
    )
  return (
    <>
      <div ref={container} />
      {problem && (
        <div>
          <p role="status" className="mt-1 text-xs text-fail">
            {problem === "script"
              ? "The browser check did not load."
              : "The browser check did not complete."}
          </p>
          <button type="button" className="text-acc underline" onClick={reset}>
            Retry browser check
          </button>
        </div>
      )}
    </>
  )
}
