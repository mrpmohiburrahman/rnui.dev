// components/prompt-modal.tsx
//
// Modal opened by the Prompt button on a Recording detail view.
//
// Signed-out visitors see GitHub and Google sign-in first (reusing the same
// ProviderActions doors as SignInControl). Once signed in, the modal fetches
// the Recording's server-only build prompt from `GET /api/prompts/[id]` with
// the Reader's Firebase Bearer token and offers one-click copy.
"use client"

import { useCallback, useEffect, useState } from "react"
import * as Dialog from "@radix-ui/react-dialog"

import { fetchRecordingPrompt } from "@/lib/prompts-client"
import {
  getReaderToken,
  lastUsedProvider,
  useReader,
  type ReaderProviderId,
} from "@/hooks/use-reader"
import { ProviderActions } from "@/components/sign-in-control"

export function PromptModal({
  open,
  onOpenChange,
  recordingId,
  caption,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  recordingId: string
  caption: string
}) {
  const { reader, ready, authError, linkAction, beginSignIn, beginJoin } =
    useReader()
  const signedIn = reader !== null

  const [signingIn, setSigningIn] = useState<ReaderProviderId | null>(null)
  const [loading, setLoading] = useState(false)
  const [promptText, setPromptText] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const loadPrompt = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const token = await getReaderToken()
      if (!token) {
        setLoadError("Sign in to view this prompt.")
        return
      }
      const text = await fetchRecordingPrompt(recordingId, token)
      setPromptText(text)
    } catch (error: unknown) {
      const message =
        error instanceof Error && error.message === "signed-out"
          ? "Your sign-in session expired. Sign in again to view this prompt."
          : error instanceof Error
            ? error.message
            : "Could not load the prompt. Try again."
      setLoadError(message)
    } finally {
      setLoading(false)
    }
  }, [recordingId])

  useEffect(() => {
    if (!open) {
      setCopied(false)
      return
    }
    setPromptText(null)
    setLoadError(null)
  }, [open, recordingId])

  useEffect(() => {
    if (!open || !signedIn) return
    void loadPrompt()
  }, [open, signedIn, loadPrompt])

  const handlePick = (id: ReaderProviderId) => {
    setSigningIn(id)
    void beginSignIn(id).finally(() => {
      setSigningIn((current) => (current === id ? null : current))
    })
  }

  const handleJoin = (providerId: string) => {
    const id: ReaderProviderId =
      providerId === "google.com" ? "google" : "github"
    setSigningIn(id)
    void beginJoin(providerId).finally(() => {
      setSigningIn((current) => (current === id ? null : current))
    })
  }

  const handleCopy = async () => {
    if (!promptText) return
    try {
      await navigator.clipboard.writeText(promptText)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setLoadError("Could not copy automatically. Select and copy the text.")
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] bg-scrim backdrop-blur-[3px]" />
        <Dialog.Content
          aria-describedby={undefined}
          className={
            signedIn
              ? "fixed left-1/2 top-1/2 z-[71] flex max-h-[85vh] w-[min(680px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-card border border-line2 bg-header p-[18px] shadow-2xl focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-acc focus-visible:outline-offset-3"
              : "fixed left-1/2 top-1/2 z-[71] w-[340px] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 rounded-card border border-line2 bg-header p-[16px] shadow-2xl focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-acc focus-visible:outline-offset-3"
          }
        >
          {!signedIn ? (
            <>
              <Dialog.Title className="m-0 px-[6px] text-[15px] font-medium tracking-[-0.01em] text-t1">
                Sign in to view the prompt
              </Dialog.Title>
              <p className="m-0 px-[6px] pb-[10px] pt-[6px] text-[12.5px] leading-[1.5] text-t2">
                Sign in with GitHub or Google to open the ready-to-use build
                prompt for “{caption}”.
              </p>
              {!ready ? (
                <p className="m-0 px-[6px] py-[8px] text-[12px] text-t3">
                  Checking sign-in status…
                </p>
              ) : (
                <ProviderActions
                  authError={authError}
                  linkAction={linkAction}
                  lastUsed={lastUsedProvider()}
                  signingIn={signingIn}
                  onPick={handlePick}
                  onJoin={handleJoin}
                  onDismiss={() => onOpenChange(false)}
                />
              )}
            </>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 pb-3">
                <div className="min-w-0">
                  <Dialog.Title className="m-0 text-[15px] font-medium tracking-[-0.01em] text-t1">
                    Build prompt — {caption}
                  </Dialog.Title>
                  <p className="m-0 mt-1 text-[12px] text-t2">
                    Paste this prompt into Claude Code, Cursor, or Codex to
                    recreate this Recording on current React Native and Expo.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label="Close prompt"
                  className="shrink-0 rounded-[7px] border border-line bg-ctrl px-2.5 py-1 text-[12px] text-t2 hover:text-t1 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-acc focus-visible:outline-offset-3"
                >
                  Close
                </button>
              </div>

              {loading && (
                <div className="rounded-[10px] border border-line bg-field p-4 text-[12.5px] text-t2">
                  Loading prompt…
                </div>
              )}

              {!loading && loadError && (
                <div
                  role="alert"
                  className="rounded-[10px] border border-line bg-field p-4 text-[12.5px] text-t2"
                >
                  <p className="m-0">{loadError}</p>
                  <button
                    type="button"
                    onClick={() => void loadPrompt()}
                    className="mt-3 rounded-[7px] border border-line2 bg-ctrl px-3 py-1.5 text-[12px] font-medium text-t1 hover:bg-header"
                  >
                    Try again
                  </button>
                </div>
              )}

              {!loading && !loadError && promptText && (
                <>
                  <pre className="m-0 max-h-[55vh] overflow-y-auto whitespace-pre-wrap break-words rounded-[10px] border border-line bg-field p-3.5 font-mono text-[12px] leading-[1.6] text-t1">
                    {promptText}
                  </pre>
                  <div className="mt-3 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      className="rounded-[9px] bg-acc px-4 py-2 text-[13px] font-medium text-on-acc focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-acc focus-visible:outline-offset-3"
                    >
                      {copied ? "Copied prompt" : "Copy prompt"}
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
