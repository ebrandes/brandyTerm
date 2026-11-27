// Zooming the mirrored picture on the phone. Local only: the page on the computer never changes size. Pure.
import type { Point } from './mirror-gestures.ts'

/** the picture is scaled from its top left corner, then moved by (x, y) screen pixels */
export interface View { scale: number; x: number; y: number }
export interface Size { width: number; height: number }

export const FITTED: View = { scale: 1, x: 0, y: 0 }
export const MAX_SCALE = 4
/** what one tap on + or − does */
export const ZOOM_STEP = 1.5

const between = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v))
const scaleWithin = (scale: number): number => between(scale, 1, MAX_SCALE)

/** along each axis the picture covers the stage, or stays at its start when it is smaller than the stage */
export function clampView(view: View, stage: Size, picture: Size): View {
  const scale = scaleWithin(view.scale)
  const axis = (at: number, room: number, size: number): number => between(at, Math.min(0, room - size * scale), 0)
  return { scale, x: axis(view.x, stage.width, picture.width), y: axis(view.y, stage.height, picture.height) }
}

/** the new scale, keeping under `from` the same spot of the picture and taking it to `to` (stage coordinates) */
function rescale(view: View, scale: number, from: Point, to: Point): View {
  const next = scaleWithin(scale)
  const ratio = next / view.scale
  return { scale: next, x: to.x - (from.x - view.x) * ratio, y: to.y - (from.y - view.y) * ratio }
}

export const zoomAt = (view: View, scale: number, center: Point): View => rescale(view, scale, center, center)

const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const apart = (a: Point, b: Point): number => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))

/** two fingers, from where they landed to where they are now: spreading zooms, moving together drags */
export function pinchView(start: View, startA: Point, startB: Point, nowA: Point, nowB: Point): View {
  const scale = start.scale * (apart(nowA, nowB) / apart(startA, startB))
  return rescale(start, scale, middle(startA, startB), middle(nowA, nowB))
}
