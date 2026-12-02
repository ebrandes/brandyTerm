// The `message_thread` gateway tool and the rules around it: a thread writes to another thread of
// its project (a reviewer to the author, a dependent to what it waits for). The coordinator stays
// the center: every message is logged in its chat, and each pair has a ceiling of round trips.
import type { Attachment, Message, Project, Thread } from '../shared/types.ts'
import { MAX_PEER_MESSAGES, PEER_PER_TURN, PEER_TEXT_MAX, pairCount, peerText } from '../shared/thread-peer.ts'
import { enqueueMessage, nextQueued } from './message-queue.ts'
import type { PlannedTask } from './coordinator.ts'
import { afterTurn } from './thread-queue.ts'
import { matchThread } from './thread-match.ts'
import type { OpenHost } from './thread-open.ts'
import type { ManageEvent } from './thread-manager.ts'

export interface PeerHost extends OpenHost {
  sendToThread(p: Project, threadId: string, text: string, atts: Attachment[]): void
  touch(): void
  /** the thread manager hears of pairs out of messages */
  manage?(p: Project, e: ManageEvent): void
}

/** messages one turn of a thread has sent (the turn is told apart by `runAt`) */
const sentInTurn = new WeakMap<Thread, { turn?: string; count: number }>()

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const SHOWN = 300

/** why a thread cannot receive a message, or undefined when it can */
function refusal(to: Thread): string | undefined {
  if (to.agent === 'antigravity') return `A thread “${to.title}” é só leitura e não recebe mensagens.`
  if (to.retired) return `A thread “${to.title}” foi ${to.retired.reason === 'superseded' ? 'substituída' : 'descartada'} e não recebe mensagens.`
  if (to.state === 'done' && !to.sessionId) return `A thread “${to.title}” já terminou e não tem sessão para continuar.`
  if (to.state === 'failed' || to.state === 'cancelled' || to.state === 'interrupted') return `A thread “${to.title}” já terminou (${to.state}) e não recebe mensagens.`
  return undefined
}

export function messageThread(host: PeerHost, projectId: string, threadId: string, args: Record<string, unknown>): string {
  const p = host.state.projects.find((x) => x.id === projectId)
  const from = p?.threads.find((x) => x.id === threadId)
  if (!p || !from) throw new Error('Não achei a thread que enviou a mensagem.')
  if (from.agent === 'antigravity') throw new Error('Esta thread é só leitura e não envia mensagens.')
  const name = str(args.to)
  const text = str(args.text)
  if (!name) throw new Error('Informe em "to" o título da thread que vai receber.')
  if (!text) throw new Error('Informe em "text" a mensagem.')
  const m = matchThread(p.threads, name, (t) => t.id !== from.id)
  if ('error' in m) {
    if (m.error === 'ambiguous') throw new Error(`Mais de uma thread combina com “${name}”: ${m.candidates.map((t) => `“${t.title}”`).join(', ')}. Use o título exato.`)
    throw new Error(`Não achei a thread “${name}” neste projeto. Chame read_thread sem title para listar as threads.`)
  }
  const to = m.thread
  const no = refusal(to)
  if (no) throw new Error(no)
  const used = pairCount(from, to)
  if (used >= MAX_PEER_MESSAGES) {
    host.manage?.(p, { kind: 'limit', from, to })
    throw new Error(`Limite de ${MAX_PEER_MESSAGES} mensagens entre “${from.title}” e “${to.title}” atingido. Não envie mais: encerre o turno com PENDENTE: dizendo o que ficou sem acordo, para o usuário decidir.`)
  }
  const turn = sentInTurn.get(from)?.turn === from.runAt ? sentInTurn.get(from)!.count : 0
  if (turn >= PEER_PER_TURN) throw new Error(`Esta thread já enviou ${PEER_PER_TURN} mensagens neste turno. Encerre o turno e junte o restante numa mensagem só.`)
  // counted before any effect, so calls made side by side cannot pass the ceilings
  sentInTurn.set(from, { turn: from.runAt, count: turn + 1 })
  from.peers = { ...from.peers, [to.id]: { title: to.title, sent: (from.peers?.[to.id]?.sent ?? 0) + 1 } }
  const left = MAX_PEER_MESSAGES - used - 1
  const shown = text.replace(/\s+/g, ' ')
  p.messages.push(host.msg('system', `“${from.title}” → “${to.title}”: ${shown.length > SHOWN ? `${shown.slice(0, SHOWN)}…` : shown}`, { threads: [from.id, to.id] }))
  const body = peerText(from.title, text, left)
  if (to.state === 'waiting') {
    // a turn now would drop its question: the message waits for the user's answer and goes after it
    enqueueMessage(to, { text: body })
    host.touch()
    return `“${to.title}” espera uma resposta do usuário: a mensagem fica guardada e chega a ela logo depois dessa resposta, sem o usuário precisar repassar (restam ${left} neste par). Não peça ao usuário para colar o texto; termine o que for seu e encerre o turno.`
  }
  if (to.state === 'done') {
    // not sendToThread: it would start the turn now, past the parallelism ceiling; pump wakes it when there is room
    enqueueMessage(to, { text: body })
    host.pump(p)
  } else {
    host.sendToThread(p, to.id, body, [])
  }
  host.touch()
  return `Mensagem entregue a “${to.title}” (restam ${left} neste par; texto de até ${PEER_TEXT_MAX} caracteres). A resposta chega a você como mensagem nesta thread: não espere em laço; termine o que for seu e encerre o turno.`
}

/** the user or the coordinator spoke to `t`: its exchanges with other threads start over */
export function resetPeers(p: Project, t?: Thread): void {
  if (!t) return
  t.peers = undefined
  for (const o of p.threads) {
    if (o.peers?.[t.id]) {
      delete o.peers[t.id]
      if (!Object.keys(o.peers).length) o.peers = undefined
    }
  }
}

type NewMessage = (author: Message['author'], text: string, extra?: Partial<Message>) => Message

/** Starts the finished threads that have messages waiting, while there is room; returns the new count of running threads. */
export function wakeIdle(p: Project, active: number, max: number, msg: NewMessage, start: (t: Thread, prompt: string, files: Attachment[]) => void): number {
  let n = active
  for (const t of p.threads) {
    if (n >= max) break
    if (t.state !== 'done' || !t.sessionId || t.retired || !nextQueued(t)) continue
    if (afterTurn(msg, p, t, (prompt, files) => start(t, prompt, files))) n++
  }
  return n
}

/** `t` waits for another thread that is still working */
export function blockedBy(p: Project, t: Thread): boolean {
  if (!t.after) return false
  const dep = p.threads.find((x) => x.id === t.after!.id)
  return !!dep && (dep.state === 'running' || dep.state === 'queued' || dep.state === 'waiting')
}

/** Resolves each task's `after` among the threads just opened, then the older ones; returns notes for what it could not. */
export function linkAfter(p: Project, tasks: PlannedTask[], opened: Thread[]): string[] {
  const notes: string[] = []
  tasks.forEach((task, i) => {
    const fresh = opened[i]
    if (!task.after || !fresh) return
    const pick = (pool: Thread[]) => matchThread(pool, task.after!, () => true)
    let m = pick(opened.filter((t) => t !== fresh))
    if ('error' in m && m.error === 'missing') m = pick(p.threads.filter((t) => t !== fresh && !t.retired))
    if ('error' in m) {
      notes.push(`Dependência não ligada: “${task.after}” ${m.error === 'ambiguous' ? 'combina com mais de uma thread' : 'não existe'}; “${fresh.title}” começa sem esperar.`)
      return
    }
    const dep = m.thread
    for (let c: Thread | undefined = dep; c; c = c.after ? p.threads.find((x) => x.id === c!.after!.id) : undefined) {
      if (c === fresh) {
        notes.push(`Dependência recusada: “${fresh.title}” esperar “${dep.title}” formaria um ciclo.`)
        return
      }
    }
    fresh.after = { id: dep.id, title: dep.title }
    const hint = `\n\nEsta thread só começa depois que a thread “${dep.title}” terminar. Comece com read_thread("${dep.title}").`
    fresh.objective += hint
    if (fresh.messages[0]) fresh.messages[0].text += hint
  })
  return notes
}
