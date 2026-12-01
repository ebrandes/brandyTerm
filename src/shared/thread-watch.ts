import type { ThreadLife } from './thread-life.ts'

/**
 * The watcher of running threads: from plain facts about a run, says whether it looks stuck and
 * why. Pure: the main process samples the facts (thread-watchdog.ts) and the UI shows the result.
 */

/** a running thread silent for this long shows as stalled */
export const STALL_MS = 4 * 60_000
/** this many identical actions in a row is a loop */
export const LOOP_REPEATS = 6
/** this long with actions but no text nor plan change is no progress */
export const NO_PROGRESS_MS = 10 * 60_000
/** fewer actions than this since the last progress may be just long commands */
export const NO_PROGRESS_ACTIONS = 5
/** a user message still waiting this long, with the thread running, is being ignored */
export const IGNORED_MS = 90_000

export type WatchKind = 'sem-sinal' | 'loop' | 'sem-progresso' | 'mensagem-ignorada'

/** What the watcher found on a running thread (kept on the thread while it holds). */
export interface ThreadWatch {
  kind: WatchKind
  /** when it was first seen */
  since: string
  detail: string
}

export interface WatchInput {
  now: number
  /** a tool call waits for the user: nothing is stuck */
  approval: boolean
  /** last sign of life of the agent */
  aliveAt: number
  /** last text or plan change (the start of the run before any) */
  progressAt: number
  /** actions since then */
  actions: number
  /** the last action and how many times in a row it came */
  repeat: { label: string; count: number }
  /** since when the oldest message still to be delivered waits */
  queuedSince?: number
  /** signs of life of the run's processes; absent when they were not (or could not be) looked at */
  life?: ThreadLife
}

const minutes = (ms: number): number => Math.floor(ms / 60_000)

export function detectStall(i: WatchInput): { kind: WatchKind; detail: string } | undefined {
  if (i.approval) return undefined
  const silent = i.now - i.aliveAt
  if (silent >= STALL_MS && !i.life?.active) return { kind: 'sem-sinal', detail: `Sem sinal do agente há ${minutes(silent)} min: pode estar parada.` }
  // the same answer while something works behind it may be a wait: it takes longer to call it a loop
  if (i.repeat.count >= (i.life?.work ? LOOP_REPEATS * 3 : LOOP_REPEATS)) return { kind: 'loop', detail: `Possível loop: ${i.repeat.count} vezes seguidas a mesma ação (${i.repeat.label}).` }
  if (i.queuedSince !== undefined && i.now - i.queuedSince > IGNORED_MS)
    return { kind: 'mensagem-ignorada', detail: 'Sua mensagem ainda não chegou ao agente: ele segue no que estava fazendo.' }
  const stuck = i.now - i.progressAt
  if (!i.life?.work && stuck >= NO_PROGRESS_MS && i.actions >= NO_PROGRESS_ACTIONS)
    return { kind: 'sem-progresso', detail: `Há ${minutes(stuck)} min agindo sem escrever nada nem avançar o plano (${i.actions} ações).` }
  return undefined
}
