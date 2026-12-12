import { subscribeEmail } from "@/app/actions/subscribe-email"

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null)
  if (!form) return new Response(null, { status: 400 })
  const auth = request.headers.get("authorization")
  if (auth && !auth.startsWith("Bearer "))
    return new Response(null, { status: 401 })
  return Response.json(await subscribeEmail(form, auth?.slice(7)))
}
