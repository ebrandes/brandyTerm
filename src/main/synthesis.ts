import { markSent } from '../shared/thread-report-state.ts'
import type { Message, Project, Summary, Thread } from '../shared/types.ts'
import { buildSynthesisPrompt } from './coordinator.ts'
import type { Engine } from './engine.ts'
import { promisesAction } from './plan-check.ts'
import { NO_REPLY } from './settle.ts'
import { withNotes } from './plan-dispatch.ts'
import { stableBlock } from './memory.ts'
import { holdStable, remember, rotateSession, stableChanged } from './coordinator-memory.ts'
import { threadSummary } from './summary-parts.ts'
import { CANCELLED } from './coordinator-cancel.ts'
import { applyClosings } from './thread-close.ts'

const TERMINAL = new Set(['done', 'failed', 'cancelled', 'interrupted'])

/** A thread the user talked to directly reports back in the main chat, without a synthesis. */
export function reportDirect(engine: Engine, p: Project, t: Thread): void {
  const answer = t.pending === NO_REPLY ? 'terminou sem responder' : 'respondeu'
  const bad = t.state === 'interrupted' ? 'parou no meio; abra a thread e use Retomar.' : `falhou: ${t.note}`
  const text = `A thread “${t.title}” ${t.state === 'done' ? `${answer}.` : bad}`
  const summaries: Summary[] | undefined =
    t.state === 'done' && t.summary ? [threadSummary(t, t.summary)] : undefined
  const post = (): void => {
    const message = engine.msg('agent', text, { summaries, isError: t.state === 'failed' })
    p.messages.push(message)
    if (summaries) markSent(t, message.time)
    engine.touch()
  }
  if (t.state === 'done' && t.resolved && engine.reporter.report(p, t, 'curto', post)) return
  post()
}

const NOTHING_OPENED = 'Nenhuma thread foi aberta por esta síntese; peça para eu abrir.'

/** a synthesis runs no actions, so one that promises them gets a notice */
export const synthesisText = (reply: string): string => (promisesAction(reply) ? withNotes(reply, [NOTHING_OPENED]) : reply)

/** When every thread of a request has finished, the coordinator writes one closing answer. */
export function maybeSynthesize(engine: Engine, p: Project, requestId: string): void {
  const group = p.threads.filter((t) => t.requestId === requestId)
  if (!group.length || p.synthesized.includes(requestId)) return
  if (!group.every((t) => TERMINAL.has(t.state))) return
  p.synthesized.push(requestId)
  if (group.every((t) => t.state === 'cancelled')) return
  const summaries: Summary[] = group
    .filter((t) => t.state === 'done' || t.state === 'failed')
    .map((t) => threadSummary(t, t.summary ?? t.note ?? ''))
  const sending = trackSending(engine, group.filter((t) => t.state === 'done'))
  engine.enqueue(p, async () => {
    try {
      rotateSession(p, engine.coordAgent(p))
      const memory = p.path ? stableBlock(p.path) : ''
      const res = await engine.askCoordinator(p, buildSynthesisPrompt(group, p.path, !p.path || stableChanged(p, p.path)))
      if (!('error' in res)) holdStable(p, memory)
      if ('error' in res) {
        const cancelled = res.error === CANCELLED
        const message = engine.msg('coordinator', cancelled ? 'Síntese cancelada. Resultado das threads abaixo.' : 'As threads terminaram, mas não consegui montar a síntese. Resultado parcial abaixo.', { summaries })
        p.messages.push(message)
        sending.sent(message)
        if (!cancelled) engine.fail(p, `O coordenador falhou na síntese. ${res.error}`)
        return
      }
      const notes = applyClosings(group, res.plan, sending.sameTurn())
      const message = engine.msg('coordinator', withNotes(synthesisText(res.plan.reply), notes), { summaries })
      p.messages.push(message)
      sending.sent(message)
      remember(engine, p, res.plan.memory)
    } finally {
      sending.end()
    }
  })
}

/** While the synthesis is written, its finished threads show as sending; a thread on a new turn is left alone. */
function trackSending(engine: Engine, threads: Thread[]) {
  const turns = threads.map((t) => ({ t, runAt: t.runAt }))
  for (const t of threads) t.reporting = true
  if (threads.length) engine.touch()
  const sameTurn = () => turns.filter((x) => x.t.runAt === x.runAt).map((x) => x.t)
  return {
    sameTurn,
    sent(message: Message): void {
      for (const t of sameTurn()) markSent(t, message.time)
    },
    end(): void {
      // a report of its own still being written keeps the thread as sending
      for (const t of sameTurn()) if (!engine.reporter.writing(t.id)) t.reporting = undefined
      if (threads.length) engine.touch()
    }
  }
}
