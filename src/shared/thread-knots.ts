// The thread manager's eye on a project: which threads stand still waiting on someone, and
// whether they wait on each other (a knot only the user could untie by hand until now). Pure.
import type { Thread } from './types.ts'

/** the thread stopped and waits on the user: a question, or something left pending */
export const awaitsUser = (t: Thread): boolean => !t.retired && (t.state === 'waiting' || (t.state === 'done' && !!t.pending))

/** what the thread left for someone else: its question and its pending line */
export const waitText = (t: Thread): string => [t.question?.text, t.pending].filter(Boolean).join('\n')

const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ')

/** a title this long is not an everyday word: found anywhere in the text it names the thread */
const DISTINCT = 12

/**
 * The text names the thread: its full title (a short one only in quotes, so "Testes" is not any
 * mention of tests), or the part after a "Ep.1:"-like prefix when long enough.
 */
export function names(text: string, t: Thread): boolean {
  const hay = fold(text)
  const title = fold(t.title).replace(/(…|\.{3})\s*$/, '').trim()
  if (!title) return false
  if (title.length >= DISTINCT && hay.includes(title)) return true
  if (['"', '“', '«', "'"].some((q) => hay.includes(`${q}${title}${q === '“' ? '”' : q === '«' ? '»' : q}`))) return true
  const tail = title.includes(':') ? title.slice(title.indexOf(':') + 1).trim() : ''
  return tail.length >= DISTINCT && hay.includes(tail)
}

/** the text says it depends on another thread, even without naming which */
const SPEAKS_OF_THREADS = /\bthreads?\b|\brevis[oa]r[a]?\b|\bentrega\b/i

export interface Knot {
  /** threads that stand still on each other or on the user */
  threads: Thread[]
  /** pairs `waiter -> waited` the texts name outright */
  edges: [Thread, Thread][]
  /** stable while the knot stays the same: the manager looks at a knot once */
  signature: string
}

/**
 * Two or more threads waiting at the same time, where at least one says it waits on another thread
 * (by name or in general words). Each one alone is an ordinary question for the user; together
 * they are the mess the manager is for.
 */
export function findKnot(threads: Thread[]): Knot | undefined {
  const stuck = threads.filter(awaitsUser)
  if (stuck.length < 2) return undefined
  const edges: [Thread, Thread][] = []
  for (const a of stuck) {
    const text = waitText(a)
    for (const b of threads) if (b !== a && !b.retired && names(text, b)) edges.push([a, b])
  }
  if (!edges.length && !stuck.some((t) => SPEAKS_OF_THREADS.test(waitText(t)))) return undefined
  const signature = stuck
    .map((t) => `${t.id}:${waitText(t).length}:${waitText(t).slice(0, 40)}`)
    .sort()
    .join('|')
  return { threads: stuck, edges, signature }
}

/** Threads waiting on `done` by name, that it just finished for: they can go on now. */
export function released(threads: Thread[], done: Thread): Thread[] {
  if (done.state !== 'done' || done.pending || done.retired) return []
  return threads.filter((t) => t !== done && t.state === 'done' && !!t.pending && !!t.sessionId && !t.retired && t.agent !== 'antigravity' && names(t.pending!, done))
}
