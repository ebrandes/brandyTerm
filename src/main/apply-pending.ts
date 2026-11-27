// Resolves the pendency of a thread that waited for an approval once the user decides it in the
// apply queue, on the panel or on the thread's card. No model call is made for it.
import { asksForApply } from '../shared/apply-pending.ts'
import type { ApplyDecision, ApplyItem } from '../shared/apply-queue.ts'
import type { Project, Thread } from '../shared/types.ts'
import type { ApplyQueue, QueueHost } from './apply-queue.ts'
import { concludeThread, type ConcludeHost } from './thread-conclude.ts'

const LABEL: Record<ApplyDecision, string> = {
  approved: 'Aplicação aprovada por você',
  released: 'Aplicação liberada: não precisa de aprovação',
  discarded: 'Aplicação descartada por você'
}

type Queue = Pick<ApplyQueue, 'list' | 'decisions' | 'decisionTaken'>

/** still working, or writing the summary that may leave it waiting */
const unsettled = (t: Thread): boolean => t.state === 'running' || t.state === 'queued' || !!t.reporting

/** Watches the app and settles each decision once its thread stops. Returns how to stop watching. */
export function bindApplyPending(host: QueueHost, queue: Queue, conclude: ConcludeHost): () => void {
  let working = false

  const find = (item: ApplyItem): { p?: Project; t?: Thread } => {
    const p = host.state.projects.find((x) => x.id === item.projectId)
    return { p, t: p?.threads.find((x) => x.id === item.threadId) }
  }
  const ready = (item: ApplyItem): boolean => {
    const { t } = find(item)
    return !t || !unsettled(t)
  }

  const take = (item: ApplyItem): void => {
    // first: resolving touches the app, which comes back here
    queue.decisionTaken(item.id)
    const { p, t } = find(item)
    const question = t?.state === 'waiting' ? t.question : undefined
    if (!p || !t || !question || !asksForApply({ question: question.text, more: question.more })) return
    if (queue.list().some((i) => i.status === 'approval' && i.projectId === p.id && i.threadId === t.id)) return
    const label = LABEL[item.unsettled!]
    p.messages.push(host.msg('system', `Pendência da thread “${t.title}” resolvida: ${label}.`))
    concludeThread(conclude, p, t, label)
  }

  const onChange = (): void => {
    if (working) return
    working = true
    try {
      for (let item = queue.decisions().find(ready); item; item = queue.decisions().find(ready)) take(item)
    } finally {
      working = false
    }
  }

  host.on('change', onChange)
  onChange()
  return () => void host.off('change', onChange)
}
