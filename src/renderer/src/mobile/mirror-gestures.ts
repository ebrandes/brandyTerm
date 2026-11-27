// From fingers and the phone keyboard to what the mirrored page receives. Pure.
import type { MirrorInput } from '../../../shared/remote/mirror.ts'

export interface Point { x: number; y: number }
/** where the picture is on the phone screen */
export interface Box { left: number; top: number; width: number; height: number }
/** the page's viewport in CSS pixels */
export interface PageSize { width: number; height: number }

/** a finger that moved less than this many screen pixels tapped */
export const SLOP = 10
/** longer texts go in pieces (the computer takes up to 4000 characters at a time) */
const MAX_PIECE = 2000

const within = (v: number, max: number): number => Math.min(max, Math.max(0, Math.round(v)))

export function toPage(p: Point, box: Box, page: PageSize): Point | null {
  if (box.width <= 0 || box.height <= 0) return null
  return {
    x: within(((p.x - box.left) / box.width) * page.width, page.width),
    y: within(((p.y - box.top) / box.height) * page.height, page.height)
  }
}

export const moved = (from: Point, to: Point): boolean => Math.hypot(to.x - from.x, to.y - from.y) >= SLOP

export function tapInput(at: Point, box: Box, page: PageSize): MirrorInput | null {
  const p = toPage(at, box, page)
  return p && { type: 'tap', ...p }
}

/** dragging the finger up scrolls the page down, as on the phone itself */
export function scrollInput(from: Point, to: Point, box: Box, page: PageSize): MirrorInput | null {
  const p = toPage(to, box, page)
  if (!p) return null
  const scale = page.width / box.width
  const dx = Math.round((from.x - to.x) * scale)
  const dy = Math.round((from.y - to.y) * scale)
  return dx || dy ? { type: 'scroll', ...p, dx, dy } : null
}

/** what to send so the page's field follows the phone's: erase back to the common start, then type the rest */
export function typingDiff(before: string, after: string): MirrorInput[] {
  const a = Array.from(before)
  const b = Array.from(after)
  let same = 0
  while (same < a.length && same < b.length && a[same] === b[same]) same++
  const out: MirrorInput[] = []
  for (let i = same; i < a.length; i++) out.push({ type: 'key', key: 'Backspace' })
  for (let i = same; i < b.length; i += MAX_PIECE) out.push({ type: 'text', text: b.slice(i, i + MAX_PIECE).join('') })
  return out
}

/** one thing at a time, in the order it was done: a tap must not overtake the typing before it */
export function inOrder<T>(send: (item: T) => Promise<unknown>, failed: (error: unknown) => void): (items: T[]) => Promise<void> {
  let tail: Promise<void> = Promise.resolve()
  return items => {
    tail = tail.then(async () => {
      for (const item of items) await send(item)
    }).catch(failed)
    return tail
  }
}
