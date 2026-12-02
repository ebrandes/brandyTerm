import type { ThreadLife } from './thread-life.ts'

/**
 * The watcher of running threads: from plain facts about a run, says whether it looks stuck and
 * why. Pure: the main process samples the facts (thread-watchdog.ts) and the UI shows the result.
 */

/** a running thread silent for this long shows as stalled */
export const STALL_MS = 4 * 60_000
/** this many identical actions in a row is a loop */
export const LOOP_REPEATS = 6
/** this long without progress, a few calls going round is a loop too */
export const NO_PROGRESS_MS = 10 * 60_000
/** the latest actions since the last progress that are looked at for a cycle */
export const CYCLE_WINDOW = 12
/** that many actions made of at most this many different calls are going round */
export const CYCLE_DISTINCT = 3
/** this long and this many actions with no text nor plan change deserve a note, not a warning */
export const EXPLORING_MS = 30 * 60_000
export const EXPLORING_ACTIONS = 30
/** a call named in the cycle warning is cut to this */
const LABEL_CHARS = 60
/** a user message still waiting this long, with the thread running, is being ignored */
export const IGNORED_MS = 90_000

export type WatchKind = 'sem-sinal' | 'loop' | 'mensagem-ignorada' | 'explorando'

/** 'explorando' only informs: the run is moving, there is nothing to act on */
export const isAlert = (kind: WatchKind): boolean => kind !== 'explorando'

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
  /** how many of the latest actions since the last progress are known (up to CYCLE_WINDOW) */
  recent: number
  /** the label of each different call among them */
  distinct: string[]
  /** since when the oldest message still to be delivered waits */
  queuedSince?: number
  /** signs of life of the run's processes; absent when they were not (or could not be) looked at */
  life?: ThreadLife
}

const minutes = (ms: number): number => Math.floor(ms / 60_000)

const short = (label: string): string => (label.length > LABEL_CHARS ? `${label.slice(0, LABEL_CHARS - 1)}…` : label)

/** the latest actions are only a few calls, over and over */
export const isCycle = (recent: number, distinct: number): boolean => recent >= CYCLE_WINDOW && distinct <= CYCLE_DISTINCT

export function detectStall(i: WatchInput): { kind: WatchKind; detail: string } | undefined {
  if (i.approval) return undefined
  const silent = i.now - i.aliveAt
  if (silent >= STALL_MS && !i.life?.active) {
    const detail = i.life
      ? `Sem atividade há ${minutes(silent)} min: nenhum sinal do agente e os processos dele estão parados.`
      : `Sem sinal do agente há ${minutes(silent)} min: pode estar parada.`
    return { kind: 'sem-sinal', detail }
  }
  // the same answer while something works behind it may be a wait: it takes longer to call it a loop
  if (i.repeat.count >= (i.life?.work ? LOOP_REPEATS * 3 : LOOP_REPEATS)) return { kind: 'loop', detail: `Possível loop: a mesma ação ${i.repeat.count} vezes seguidas, sem resultado diferente (${i.repeat.label}).` }
  if (i.queuedSince !== undefined && i.now - i.queuedSince > IGNORED_MS)
    return { kind: 'mensagem-ignorada', detail: 'Sua mensagem ainda não chegou ao agente: ele segue no que estava fazendo.' }
  const stuck = i.now - i.progressAt
  // how many actions without text says nothing by itself: only going round the same ones does
  if (!i.life?.work && stuck >= NO_PROGRESS_MS && isCycle(i.recent, i.distinct.length)) {
    const same = i.distinct.length === 1 ? 'são a mesma' : `se repetem entre as mesmas ${i.distinct.length}`
    return { kind: 'loop', detail: `Possível loop: as últimas ${i.recent} ações ${same}, sem resultado diferente (${i.distinct.map(short).join('; ')}).` }
  }
  if (stuck >= EXPLORING_MS && i.actions >= EXPLORING_ACTIONS && !isCycle(i.recent, i.distinct.length))
    return { kind: 'explorando', detail: `Há ${minutes(stuck)} min lendo e executando ações variadas, sem escrever texto nem mudar o plano (${i.actions} ações). A thread segue ativa.` }
  return undefined
}
