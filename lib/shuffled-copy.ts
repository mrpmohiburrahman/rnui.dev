/** Shuffle the full result set and put a different item first on each click. */
export function shuffledCopy<T>(items: readonly T[]): T[] {
  const copy = [...items]
  if (copy.length < 2) return copy
  const first = 1 + Math.floor(Math.random() * (copy.length - 1))
  ;[copy[0], copy[first]] = [copy[first], copy[0]]
  for (let i = copy.length - 1; i > 1; i--) {
    const j = 1 + Math.floor(Math.random() * i)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}
