// app/api/prompts/[id]/route.ts
//
// Authenticated server route for reading one Recording's ready prompt.
//
// Requires a valid Firebase ID token verified by `verifyReader`. Unauthenticated
// callers, crawlers, and bots always receive HTTP 401 with zero prompt text.
// Every response carries strict no-store and no-index/no-AI headers.

import { NextResponse } from "next/server"
import { allRecordings } from "@/data/catalogue"

import { verifyReader } from "@/lib/firebase-token"
import {
  isRecordingId,
  PROMPT_SECURITY_HEADERS,
  readRecordingPrompt,
} from "@/lib/prompts"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const KNOWN_IDS = new Set(allRecordings.map((recording) => recording.id))

function json(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, {
    status,
    headers: PROMPT_SECURITY_HEADERS,
  })
}

async function readerUid(request: Request): Promise<string | null> {
  try {
    const reader = await verifyReader(request.headers.get("authorization"))
    return reader.uid
  } catch {
    return null
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  // Always verify authentication first so unauthenticated probes cannot learn
  // which Recording ids exist or have prompts.
  const uid = await readerUid(request)
  if (!uid) {
    return json({ message: "Sign in to view prompts." }, 401)
  }

  const { id } = await context.params
  if (!isRecordingId(id)) {
    return json({ message: "Invalid Recording id." }, 400)
  }

  if (!KNOWN_IDS.has(id)) {
    return json({ message: "Recording not found." }, 404)
  }

  try {
    const prompt = await readRecordingPrompt(id)
    if (!prompt) {
      return json({ message: "Prompt is not available yet." }, 404)
    }
    return json({ id, prompt }, 200)
  } catch (error) {
    console.error(`GET /api/prompts/${id} failed:`, error)
    return json({ message: "Could not load prompt. Try again." }, 500)
  }
}
