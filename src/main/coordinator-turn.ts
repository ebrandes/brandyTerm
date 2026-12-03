// What happens with the coordinator's answer to the user: check it against what it does, run its
// actions and post the reply. Runs inside the project's coordinator queue.
import { randomUUID } from 'node:crypto'
import type { Attachment, Message, Project, Thread } from '../shared/types.ts'
import type { Plan, PlannedTask } from './coordinator.ts'
import type { MemoryNote } from './memory.ts'
import type { Override } from './router.ts'
import type { ModelPick } from '../shared/model-prefix.ts'
import { linkAfter } from './thread-peer.ts'
import { dispatchReplies, retireReplaced, withNotes, type ThreadSender } from './plan-dispatch.ts'
import { confirmsProposal, hasAction, unbacked } from './plan-check.ts'

export interface TurnHost extends ThreadSender {
  msg(author: Message['author'], text: string, extra?: Partial<Message>): Message
  askCoordinator(p: Project, prompt: string, pick?: ModelPick): Promise<{ plan: Plan } | { error: string }>
  createThread(p: Project, task: PlannedTask, requestId: string, atts?: Attachment[]): Thread
  route(tasks: PlannedTask[], override: Override, p: Project): Promise<PlannedTask[]>
  pump(p: Project): void
  /** the user cancelled this coordinator job */
  stopped?(p: Project): boolean
  remember(p: Project, notes: MemoryNote[]): void
}

const STOPPED = 'Cancelado antes de abrir as threads.'

const INVALID = 'A resposta do coordenador veio fora do formato; nenhuma ação foi executada.'

const GAPS = {
  promise: {
    said: 'Seu reply disse que delegou ou vai começar algo',
    note: 'Nada foi aberto: o coordenador disse que ia delegar e não devolveu tarefas. Repita o pedido.'
  },
  confirmation: {
    said: 'O usuário confirmou a sua proposta de abrir trabalho em threads',
    note: 'Nada foi aberto: você confirmou a proposta e o coordenador não devolveu tarefas. Repita o pedido dizendo o que cada thread deve fazer.'
  }
}

const retryPrompt = (said: string): string =>
  `${said}, mas tasks, forward, resume, ask e answers vieram vazios: nada vai acontecer. Devolva o JSON completo com as ações, ou reescreva o "reply" dizendo que nada foi aberto e por quê. Somente JSON.`

/** the coordinator's last message, unless a thread spoke after it; read it before the user's new messages go in */
export function lastProposal(p: Project): string | undefined {
  const said = [...p.messages].reverse().find((m) => m.author === 'coordinator' || m.author === 'agent')
  return said?.author === 'coordinator' ? said.text : undefined
}

/** One retry, in the same session, for an answer that should act and does not. */
async function settle(host: TurnHost, p: Project, plan: Plan, confirmed: boolean, pick?: ModelPick): Promise<{ plan: Plan; warning?: string }> {
  if (plan.invalid) return { plan, warning: INVALID }
  const gap = hasAction(plan) ? undefined : unbacked(plan) ? GAPS.promise : confirmed ? GAPS.confirmation : undefined
  if (!gap) return { plan }
  console.warn('[coordinator] resposta sem ação, pedindo de novo')
  const res = await host.askCoordinator(p, retryPrompt(gap.said), pick)
  if ('error' in res || res.plan.invalid) return { plan, warning: gap.note }
  const second = { ...res.plan, memory: res.plan.memory.length ? res.plan.memory : plan.memory }
  return { plan: second, warning: hasAction(second) ? undefined : gap.note }
}

/** a turn that did nothing but pass the user's answers on to waiting threads */
const onlyAnswers = (plan: Plan): boolean => plan.answers.length > 0 && !hasAction({ ...plan, answers: [] })

/**
 * `route.text` is what the user typed; `proposal` is what the coordinator had said before that;
 * `said` are the chat entries of what the user sent in this turn.
 */
export async function applyPlan(host: TurnHost, p: Project, answered: Plan, route: Override, atts: Attachment[], proposal = lastProposal(p), said: Message[] = []): Promise<void> {
  const confirmed = confirmsProposal(route.text, proposal)
  const { plan, warning } = await settle(host, p, answered, confirmed, route.kind === 'pick' ? route.pick : undefined)
  const requestId = randomUUID()
  const reply = host.msg('coordinator', plan.reply)
  p.messages.push(reply)
  host.remember(p, plan.memory)
  const sent = dispatchReplies(host, p, plan, atts)
  const routed = await host.route(plan.tasks, route, p)
  // cancelled meanwhile: nothing new opens (nor replaces a thread)
  const stopped = !!host.stopped?.(p)
  const tasks = stopped ? [] : routed
  const opened = tasks.map((task) => host.createThread(p, task, requestId, atts))
  const unresolved = [...sent.notes, ...retireReplaced(p, tasks, opened), ...linkAfter(p, tasks, opened)]
  if (unresolved.length) console.warn('[coordinator] títulos não resolvidos:', unresolved)
  const notice = stopped && (routed.length || warning) ? STOPPED : warning
  reply.text = withNotes(reply.text, notice ? [notice, ...unresolved] : unresolved)
  const shown = [...new Set([...opened.map((t) => t.id), ...sent.resumed, ...sent.forwarded])]
  if (shown.length) reply.threads = shown
  // an answer that arrived stays only in the thread; with files it stays here, they are not passed on
  if (onlyAnswers(plan) && !warning && !unresolved.length && !atts.length) {
    const gone = new Set([...said, reply].map((m) => m.id))
    p.messages = p.messages.filter((m) => !gone.has(m.id))
  }
  host.pump(p)
}
