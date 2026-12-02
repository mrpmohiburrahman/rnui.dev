// lib/prompts-client.ts
//
// Browser client for fetching a Recording's ready prompt after sign-in.
// Always sends the signed-in Reader's Firebase ID token and disables HTTP cache.

type PromptResponse = {
  id: string
  prompt: string
}

function isPromptResponse(value: unknown): value is PromptResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { id?: unknown }).id === "string" &&
    typeof (value as { prompt?: unknown }).prompt === "string"
  )
}

/**
 * Fetch one Recording's build prompt for the signed-in Reader.
 * Throws `"signed-out"` on HTTP 401 so the modal can ask for sign-in again.
 */
export async function fetchRecordingPrompt(
  recordingId: string,
  token: string
): Promise<string> {
  const res = await fetch(`/api/prompts/${encodeURIComponent(recordingId)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  })
  if (res.status === 401) {
    throw new Error("signed-out")
  }
  if (res.status === 404) {
    throw new Error("Prompt is not available for this Recording yet.")
  }
  if (!res.ok) {
    throw new Error(`Could not load prompt (HTTP ${res.status}).`)
  }
  const body: unknown = await res.json()
  if (!isPromptResponse(body)) {
    throw new Error("Server returned an invalid prompt response.")
  }
  return body.prompt
}
