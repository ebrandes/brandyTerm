import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { hiddenAtOpen, hiddenNow, showMore } from './message-window'

/** The window over one conversation (`key`), keeping what is on screen in place when it grows upwards. */
export function useMessageWindow(key: string, total: number, box: RefObject<HTMLElement>) {
  const [state, setState] = useState(() => ({ key, hidden: hiddenAtOpen(total) }))
  const current = state.key === key ? state : { key, hidden: hiddenAtOpen(total) }
  // adjusted during render, so another conversation never paints with this one's window
  if (current !== state) setState(current)
  const hidden = hiddenNow(current.hidden, total)

  /** distance from the bottom, to restore once the older rows are in */
  const keep = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (el && keep.current !== null) el.scrollTop = el.scrollHeight - keep.current
    keep.current = null
  }, [hidden, box])

  const more = (): void => {
    const el = box.current
    if (el) keep.current = el.scrollHeight - el.scrollTop
    setState({ key, hidden: showMore(hidden) })
  }

  return { hidden, more }
}
