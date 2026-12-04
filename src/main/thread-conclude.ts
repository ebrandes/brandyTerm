import type { Project, Thread } from '../shared/types.ts'
import { extractSummary } from './coordinator.ts'
import { holdAll } from './message-queue.ts'
import type { ThreadReporter } from './thread-report.ts'

export interface ConcludeHost {
  reporter: Pick<ThreadReporter, 'report'>
  /** synthesizes a request whose threads have all stopped */
  synthesize(p: Project, requestId: string): void
  pump(p: Project): void
  touch(): void
}

const CLOSED_NOTE = 'Concluída por você'

/** the thread waits on the user: a question, or something left pending */
const awaitsUser = (t: Thread): boolean => !t.retired && (t.state === 'waiting' || (t.state === 'done' && !!t.pending))

/** what the thread said it did, which a thread that waits keeps only in its last reply */
const lastSummary = (t: Thread): string | undefined =>
  extractSummary(t.messages.findLast((m) => m.author === 'agent' && !m.plan)?.text ?? '')

/**
 * The user closes a thread that waits on them (solved by hand or not needed). `decision` says what
 * answered its question elsewhere (the apply queue): its card shows it, and no report is asked for.
 */
export function concludeThread(host: ConcludeHost, p: Project, t: Thread, decision?: string): void {
  if (!awaitsUser(t)) return
  if (t.state === 'waiting') {
    if (decision && t.question) t.askClosed = { question: t.question.text, label: decision }
    t.state = 'done'
    t.question = undefined
    t.note = decision ?? CLOSED_NOTE
    t.summary ??= decision ? [lastSummary(t), decision].filter(Boolean).join(' · ') : CLOSED_NOTE
  }
  t.pending = undefined
  t.kept = undefined
  t.resolved = true
  // messages other threads left for after its answer would wake it again: they wait for the user
  holdAll(t)
  // a request still open tells the main chat through its synthesis; otherwise a report does
  if (!p.synthesized.includes(t.requestId)) host.synthesize(p, t.requestId)
  else if (!decision) host.reporter.report(p, t, 'curto', undefined, true)
  host.pump(p)
  host.touch()
}
