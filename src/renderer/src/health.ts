import { useEffect, useState } from 'react'
import type { ContextUse, Thread } from './types.ts'
import { STALL_MS } from '../../shared/thread-watch.ts'

export { STALL_MS }

/** Current time, refreshed every `ms` (for "há X min" labels). */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

/** a call open for this long is worth saying so */
export const LONG_TOOL_MS = 60_000

export interface RunHealth {
  /**
   * `longo`: a call has been running for a while and the agent still signals; `ativo-quieto`: nothing
   * arrives but its processes work; `sem-sinal`: nothing arrives and nothing shows it is alive
   */
  state: 'ativo' | 'longo' | 'ativo-quieto' | 'sem-sinal'
  /** age of the call running now, when there is one */
  toolSecs?: number
  /** time since the last sign of life */
  silentSecs: number
}

/** Whether a running thread is working or stuck; undefined when it is not running (or waits for you). */
export function runHealth(t: Thread, now: number): RunHealth | undefined {
  if (t.state !== 'running' || t.approval) return undefined
  // the card's clock is coarser than the events: a time ahead of it counts as zero
  const age = (iso: string) => Math.max(0, now - (Date.parse(iso) || now))
  const silent = age(t.aliveAt ?? t.updatedAt)
  const tool = t.tool ? age(t.tool.since) : undefined
  const state = silent >= STALL_MS ? (t.life?.active ? 'ativo-quieto' : 'sem-sinal') : tool !== undefined && tool >= LONG_TOOL_MS ? 'longo' : 'ativo'
  return { state, toolSecs: tool === undefined ? undefined : Math.floor(tool / 1000), silentSecs: Math.floor(silent / 1000) }
}

/** "45 s", "2 min 14 s", "1 h 05 min" */
export function formatElapsed(secs: number): string {
  const min = Math.floor(secs / 60)
  if (!min) return `${secs} s`
  if (min < 60) return `${min} min ${secs % 60} s`
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`
}

/** The warning for a run that stopped signalling. With a call open it may be just that call. */
export function silenceText(h: RunHealth): string {
  const silent = Math.floor(h.silentSecs / 60)
  if (h.toolSecs === undefined) return `Sem sinal do agente há ${silent} min — pode estar parada.`
  return `Comando em curso há ${Math.floor(h.toolSecs / 60)} min, sem sinal do agente há ${silent} min.`
}

export function formatTokens(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1).replace('.', ',')} mil`
  return String(n)
}

/** Share of the context window in use, 0..1. */
export function contextShare(c: ContextUse | undefined): number {
  return c && c.limit ? Math.min(1, c.used / c.limit) : 0
}

/** "45 mil de 200 mil (23%)" */
export function contextLabel(c: ContextUse): string {
  return `${formatTokens(c.used)} de ${formatTokens(c.limit)} (${Math.round(contextShare(c) * 100)}%)`
}
