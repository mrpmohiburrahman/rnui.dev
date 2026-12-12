export type SubscribeResult =
  | { ok: true; message?: never }
  | { ok: false; message: string }

async function change(id: string, action: string) {
  const response = await fetch("/api/counts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, action }),
  })
  if (!response.ok) throw Error("The count update failed.")
}
export const incrementViewCount = (id: string) => change(id, "view")
export const incrementVoteCount = (id: string) => change(id, "cast")
export const decrementVoteCount = (id: string) => change(id, "withdraw")
export async function subscribeEmail(
  form: FormData,
  token?: string | null
): Promise<SubscribeResult> {
  const response = await fetch("/api/subscribe", {
    method: "POST",
    body: form,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!response.ok) throw Error("The subscription request failed.")
  return response.json()
}
