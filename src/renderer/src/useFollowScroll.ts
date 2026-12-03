import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { createFollower } from './follow-scroll.ts'

/**
 * Keeps the conversation `key` at its end while content arrives, until the user scrolls up.
 * `news` changes whenever something new is in the conversation.
 */
export function useFollowScroll(key: string, news: string) {
  const box = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [follower] = useState(createFollower)
  const { following, fresh } = useSyncExternalStore(follower.subscribe, follower.state)

  const toEnd = useCallback(() => {
    if (box.current) follower.toEnd(box.current)
  }, [follower])

  // another conversation opens at its end, before it paints
  useLayoutEffect(toEnd, [key, toEnd])

  // the size is what moves the view: it also covers images, diagrams and streaming text, and runs
  // after layout and after pending scroll events, so a user who just scrolled up is already known
  useEffect(() => {
    const el = box.current
    if (!el || !content.current) return
    const ro = new ResizeObserver(() => follower.resized(el))
    ro.observe(el)
    ro.observe(content.current)
    return () => ro.disconnect()
  }, [follower])

  const seen = useRef({ key, news })
  useEffect(() => {
    const before = seen.current
    seen.current = { key, news }
    if (before.key === key && before.news !== news) follower.news()
  }, [key, news, follower])

  const onScroll = useCallback(() => {
    if (box.current) follower.scrolled(box.current)
  }, [follower])

  const onClickCapture = useCallback((e: MouseEvent) => {
    if (!(e.target as Element).closest('summary, [aria-expanded]')) return
    follower.hold()
    // a frame for the new size to be laid out and observed
    requestAnimationFrame(() => setTimeout(() => box.current && follower.settle(box.current)))
  }, [follower])

  return { box, content, away: !following, fresh, toEnd, onScroll, onClickCapture }
}
