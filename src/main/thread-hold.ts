// How long a thread's run waits for the background tasks its answer left behind.
import { promisesContinuation } from '../shared/continuation.ts'
import type { Thread } from '../shared/types.ts'
import { nextQueued } from './message-queue.ts'

/** a final answer with something left running (a server on purpose, say) waits only a little */
const HOLD_FINAL_MS = 90_000
/** an agent still waiting for its task */
const HOLD_WAITING_MS = 30 * 60_000

const FINAL = /O que mudou|^\s*RESUMO:/im

export const holdFor = (t: Thread) => (text: string): number => {
  if (nextQueued(t)) return 0
  return FINAL.test(text) && !promisesContinuation(text) ? HOLD_FINAL_MS : HOLD_WAITING_MS
}
