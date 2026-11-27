// The zoom of the mirrored picture, kept inside the stage when the stage changes (keyboard, rotation).
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { Point } from './mirror-gestures.ts'
import { FITTED, clampView, zoomAt, type View } from './mirror-zoom.ts'

export function useZoom(stage: RefObject<HTMLElement | null>, picture: RefObject<HTMLElement | null>) {
  const [view, setView] = useState<View>(FITTED)
  /** the latest one, for gestures that change it several times between two renders */
  const current = useRef(view)
  const apply = useCallback((next: View): void => {
    const box = stage.current
    const img = picture.current
    if (!box || !img) return
    const fit = clampView(
      next,
      { width: box.clientWidth, height: box.clientHeight },
      { width: img.offsetWidth, height: img.offsetHeight }
    )
    current.current = fit
    setView(fit)
  }, [stage, picture])
  useEffect(() => {
    const ro = new ResizeObserver(() => apply(current.current))
    if (stage.current) ro.observe(stage.current)
    if (picture.current) ro.observe(picture.current)
    return () => ro.disconnect()
  }, [apply, stage, picture])
  /** screen coordinates to stage coordinates */
  const inStage = useCallback((p: Point): Point => {
    const box = stage.current?.getBoundingClientRect()
    return { x: p.x - (box?.left ?? 0), y: p.y - (box?.top ?? 0) }
  }, [stage])
  /** the + and − buttons zoom around the middle of what is visible */
  const zoomBy = (factor: number): void => {
    const box = stage.current
    if (!box) return
    const center = { x: box.clientWidth / 2, y: box.clientHeight / 2 }
    apply(zoomAt(current.current, current.current.scale * factor, center))
  }
  return { view, current, apply, inStage, zoomBy, fit: () => apply(FITTED) }
}
