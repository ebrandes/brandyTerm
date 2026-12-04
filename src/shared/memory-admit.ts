/** Whether the next thread may start, from a reading of the machine's memory (pure). MB means 1024 * 1024 bytes. */

export type WaitReason = 'memory' | 'warming' | 'unknown-cap'
export type MemoryLevel = 'ok' | 'tight' | 'critical' | 'unknown'

/** what the interface shows: the machine and each running thread's process tree, heaviest first */
export interface MemoryView {
  level: MemoryLevel
  totalMB: number
  availableMB: number
  threads: { threadId: string; mb: number }[]
}

/** memory a thread is expected to take once it runs */
export const THREAD_WEIGHT_MB = 1024
/** the reserve is never below this, however little RAM the machine has */
export const MIN_RESERVE_MB = 2048
/** available below this percentage of the RAM is critical */
export const CRITICAL_PCT = 8
/** a started thread holds the next one for this long, or until its memory stops rising */
export const WARMUP_MS = 30_000
export const SAMPLE_MS = 10_000
/** threads that may run at once while the memory cannot be read */
export const UNKNOWN_CAP = 4

export const DEFAULT_RESERVE_PCT = 15
export const MIN_RESERVE_PCT = 5
export const MAX_RESERVE_PCT = 50

/** the reserve setting as used: a whole number from 5 to 50, the default when unset */
export function clampReservePct(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_RESERVE_PCT
  return Math.min(MAX_RESERVE_PCT, Math.max(MIN_RESERVE_PCT, Math.round(v)))
}

const reserveMB = (totalMB: number, reservePct: number): number => Math.max((totalMB * reservePct) / 100, MIN_RESERVE_MB)

export function admit(i: { totalMB: number; availableMB: number; reservePct: number; warming: boolean }): { ok: true } | { ok: false; reason: WaitReason } {
  if (i.warming) return { ok: false, reason: 'warming' }
  return i.availableMB - THREAD_WEIGHT_MB >= reserveMB(i.totalMB, i.reservePct) ? { ok: true } : { ok: false, reason: 'memory' }
}

export function levelOf(totalMB: number, availableMB: number, reservePct: number): MemoryLevel {
  if (availableMB < (totalMB * CRITICAL_PCT) / 100) return 'critical'
  return availableMB < reserveMB(totalMB, reservePct) ? 'tight' : 'ok'
}
