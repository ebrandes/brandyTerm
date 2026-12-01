import type { LimitWindow } from './account-types.ts'

/** A saved window as it stands now: past its reset, the number last read no longer counts. */
export function liveWindow(w: LimitWindow | undefined, nowSec: number): (LimitWindow & { renewed?: boolean }) | undefined {
  if (w?.resetsAt !== undefined && w.resetsAt <= nowSec) return { utilization: 0, renewed: true }
  return w
}
