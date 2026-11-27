// Structural sharing for the state pushed by main. Each push arrives as a fresh copy of everything;
// keeping the old object wherever nothing changed lets memo, useMemo and effect dependencies see it.

const isPlain = (v: unknown): v is Record<string, unknown> => {
  if (typeof v !== 'object' || v === null) return false
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === null
}

const idOf = (v: unknown): unknown => (isPlain(v) ? v.id : undefined)

function reuseArray(prev: unknown[], next: unknown[]): unknown[] {
  let byId: Map<unknown, unknown> | undefined
  let same = prev.length === next.length
  const out = next.map((v, i) => {
    let old = prev[i]
    // an item that moved (one removed or inserted before it) is found again by its id
    const id = idOf(v)
    if (id !== undefined && idOf(old) !== id) {
      byId ??= new Map(prev.map((p) => [idOf(p), p]))
      old = byId.get(id)
    }
    const kept = reuse(old, v)
    if (kept !== prev[i]) same = false
    return kept
  })
  return same ? prev : out
}

function reuseObject(prev: Record<string, unknown>, next: Record<string, unknown>): Record<string, unknown> {
  const keys = Object.keys(next)
  let same = Object.keys(prev).length === keys.length
  const out: Record<string, unknown> = {}
  for (const k of keys) {
    const had = Object.hasOwn(prev, k)
    out[k] = reuse(had ? prev[k] : undefined, next[k])
    // a key set to undefined is not the same as a missing key
    if (!had || out[k] !== prev[k]) same = false
  }
  return same ? prev : out
}

/** `next`, with every part deeply equal to its counterpart in `prev` replaced by that old reference. */
export function reuse<T>(prev: unknown, next: T): T {
  if (Object.is(prev, next)) return next
  if (Array.isArray(next)) return (Array.isArray(prev) ? reuseArray(prev, next) : next) as T
  if (isPlain(next)) return (isPlain(prev) ? reuseObject(prev, next) : next) as T
  return next
}
