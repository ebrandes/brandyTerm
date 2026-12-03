// Links the pendency of a thread to the requests of the apply queue that wait for the user.
import { restartFiles } from './apply-auto.ts'
import type { ApplyItem } from './apply-queue.ts'
import type { AskQuestion } from './ask-types.ts'

/** how a question made from a summary begins (main/settle.ts) */
export const OPEN_DECISION = 'A thread terminou com uma decisão sua em aberto: '

const APPROVAL = /aprova/i
const QUEUE = /\bfila\b|aplica(?:r|ç)|reinici|\bno app\b|painel/i

/** the question or card of a pendency: its first question and, when there are several, the others */
export interface PendingAsk {
  question: string
  more?: AskQuestion[]
}

/**
 * True when the only decision asked is the approval in the queue. A question the thread wrote must
 * name the queue too; one taken from its summary is already about what it left open.
 */
export function asksForApply({ question, more }: PendingAsk): boolean {
  if (more?.length || !APPROVAL.test(question)) return false
  return question.startsWith(OPEN_DECISION) || QUEUE.test(question)
}

/** the requests of the thread that the pendency waits on */
export function approvalsFor(items: ApplyItem[], projectId: string, threadId: string, ask: PendingAsk): ApplyItem[] {
  if (!asksForApply(ask)) return []
  return items.filter((i) => i.status === 'approval' && i.projectId === projectId && i.threadId === threadId)
}

/** what each button of a waiting request does (ApplyActions.tsx shows the same buttons) */
export function applyEffects(item: ApplyItem): { label: string; effect: string }[] {
  const restarts = restartFiles(item.files).length ? ' e reinicia o app' : ''
  return [
    { label: 'Aprovar', effect: `aplica no projeto quando nada estiver rodando${restarts}` },
    { label: 'Descartar', effect: 'cancela o pedido; nada é aplicado' },
    ...(item.deferredAt ? [] : [{ label: 'Deixar para depois', effect: 'o pedido continua esperando, sem chamar sua atenção' }])
  ]
}

/** how the card shows one of its requests */
export const queueCard = (item: ApplyItem): { deferred: boolean } => ({ deferred: !!item.deferredAt })
