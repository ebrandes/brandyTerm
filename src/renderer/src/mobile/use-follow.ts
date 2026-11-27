// Keeps a scrolling box at its end while output arrives, until the user scrolls up to read.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { atBottom } from './scroll.ts'

export function useFollow<T extends HTMLElement>(follow = true) {
  const ref = useRef<T>(null)
  const stick = useRef(follow)
  const [away, setAway] = useState(false)
  const toEnd = useCallback(() => {
    const box = ref.current
    if (!box) return
    stick.current = true
    setAway(false)
    box.scrollTop = box.scrollHeight
  }, [])
  const onScroll = useCallback(() => {
    const box = ref.current
    if (!box || !follow) return
    stick.current = atBottom(box.scrollTop, box.clientHeight, box.scrollHeight)
    setAway(!stick.current)
  }, [follow])
  useLayoutEffect(() => {
    const box = ref.current
    if (box && follow && stick.current) box.scrollTop = box.scrollHeight
  })
  useEffect(() => {
    const box = ref.current
    if (!box || !follow) return
    // the keyboard opening, or a <details> unfolding, changes the size without a render
    const again = (): void => {
      if (stick.current) box.scrollTop = box.scrollHeight
    }
    const ro = new ResizeObserver(again)
    ro.observe(box)
    return () => ro.disconnect()
  }, [follow])
  return { ref, onScroll, away, toEnd }
}
