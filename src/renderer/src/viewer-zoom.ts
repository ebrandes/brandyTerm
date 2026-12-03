// Zoom of what the preview shows. Pure.
const STEPS = [0.25, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]
export const MIN_ZOOM = STEPS[0]
export const MAX_ZOOM = STEPS[STEPS.length - 1]

export type ZoomAction = 'in' | 'out' | 'reset'

export function zoomBy(zoom: number, action: ZoomAction): number {
  if (action === 'reset') return 1
  return action === 'in' ? (STEPS.find((s) => s > zoom) ?? MAX_ZOOM) : ([...STEPS].reverse().find((s) => s < zoom) ?? MIN_ZOOM)
}

export const zoomLabel = (zoom: number): string => `${Math.round(zoom * 100)}%`

export function zoomKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): ZoomAction | null {
  if ((!e.ctrlKey && !e.metaKey) || e.altKey) return null
  if (e.key === '=' || e.key === '+') return 'in'
  if (e.key === '-') return 'out'
  return e.key === '0' ? 'reset' : null
}
