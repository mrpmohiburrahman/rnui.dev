import { allRecordings } from "@/data/catalogue"

import { counters } from "@/lib/counters-firestore"
import { getRecordings } from "@/app/actions/get-recordings"

const ids = new Set<string>(allRecordings.map((r) => r.id))
export async function GET() {
  const recordings = await getRecordings()
  if (!recordings.length) return new Response(null, { status: 503 })
  return Response.json(
    Object.fromEntries(
      recordings.map(({ id, view_count, vote_count }) => [
        id,
        { view_count, vote_count },
      ])
    ),
    { headers: { "Cache-Control": "public, max-age=60" } }
  )
}
export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return new Response(null, { status: 415 })
  const { id, action } = (await request.json().catch(() => null)) ?? {}
  if (!ids.has(id)) return new Response(null, { status: 400 })
  if (action === "view") await counters.recordView(id)
  else if (action === "cast" || action === "withdraw")
    await counters.changeVote(id, action)
  else return new Response(null, { status: 400 })
  return new Response(null, { status: 204 })
}
