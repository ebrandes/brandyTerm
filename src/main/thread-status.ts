// How each thread is listed in the coordinator's prompt: what it is for, what it is doing now,
// what already changed, what comes next and what is missing or the user's to do. No model call.
import { COORDINATOR_CLOSED_NOTE } from './thread-close.ts'
import { AGENT_NAMES, type Thread, type Todo } from '../shared/types.ts'
import { isAlert } from '../shared/thread-watch.ts'
import type { AskQuestion } from '../shared/ask-types.ts'
import { MAX_PEER_MESSAGES, pairCount } from '../shared/thread-peer.ts'
import { answerParts, labelled } from './summary-parts.ts'

/** how long after being asked a request still counts as recent */
const RECENT_MIN = 30
const FIELD_CHARS = 200
const ASK_CHARS = 300
const ITEM_CHARS = 80
const LIST_ITEMS = 3

function cut(text: string | undefined, max = FIELD_CHARS): string {
  const plain = (text ?? '').replace(/\s+/g, ' ').trim()
  return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain
}

const part = (label: string, value: string): string => (value ? ` · ${label}: ${value}` : '')
const list = (items: string[]): string => items.map((x) => cut(x, ITEM_CHARS)).join('; ')
const todosIn = (t: Thread, status: Todo['status']): string[] => (t.todos ?? []).filter((x) => x.status === status).map((x) => x.text)

const minutesSince = (t: Thread, now: number): number => Math.floor((now - Date.parse(t.createdAt)) / 60_000)
const age = (minutes: number): string => (minutes < RECENT_MIN ? ` · criada há ${Math.max(minutes, 0)} min` : '')

function doingNow(t: Thread): string {
  if (t.state === 'running') return cut(todosIn(t, 'in_progress')[0] ?? t.steps?.at(-1) ?? t.note)
  if (t.state === 'waiting') return 'parada, esperando o usuário'
  const why = t.state === 'queued' ? 'nada, está na fila' : 'nada'
  return t.note ? `${why}. ${cut(t.note)}` : why
}

function changed(t: Thread): string {
  const tasks = todosIn(t, 'completed').slice(-LIST_ITEMS)
  const files = [...new Set((t.files ?? []).map((f) => f.path))].slice(-LIST_ITEMS)
  return [cut(t.summary), tasks.length ? `tarefas concluídas: ${list(tasks)}` : '', files.length ? `arquivos alterados: ${list(files)}` : '']
    .filter(Boolean)
    .join('; ')
}

function userPart(t: Thread): string {
  const items = [
    t.approval ? `autorizar dentro da thread: ${cut(t.approval.summary)}` : '',
    ...(t.logins ?? []).map((l) => `fazer login em ${l.name}, dentro da thread`)
  ]
  return items.filter(Boolean).join('; ')
}

/** a thread that is not over: running, queued, interrupted, failed, or waiting without a question */
function openFields(t: Thread): string {
  return [
    part('fazendo agora', doingNow(t)),
    part('já mudou', changed(t)),
    part('a seguir', list(todosIn(t, 'pending').slice(0, LIST_ITEMS))),
    part('falta', [cut(t.pending), t.watch && isAlert(t.watch.kind) ? `atenção: ${cut(t.watch.detail)}` : ''].filter(Boolean).join('; ')),
    part('precisa de você', userPart(t))
  ].join('')
}

/** a finished thread: its summary, and the rest read from its final answer */
function doneFields(t: Thread): string {
  const last = t.messages?.findLast((m) => m.author === 'agent' && !m.plan)?.text ?? ''
  return [
    part('já mudou', cut(t.summary ?? t.note)),
    part('a seguir', labelled(last.split('\n'), 'Próximo passo') ?? ''),
    part('falta', cut(t.pending ?? answerParts(last).missing)),
    part('conferir', cut(t.review)),
    part('situação', t.resolved && t.note === COORDINATOR_CLOSED_NOTE ? 'fechada pelo coordenador, pode reabrir com forward' : ''),
    // once the user answered or approved, the action is no longer theirs to take
    part('precisa de você', t.askClosed || t.resolved ? '' : (answerParts(last).needsYou ?? ''))
  ].join('')
}

/** one question with all that is needed to relay it: why it is asked and what each option leads to */
function asked(q: AskQuestion): string {
  const options = q.options?.map((o, i) => {
    const effect = q.effects?.[i]
    return `${cut(o, ITEM_CHARS)}${i === 0 && q.recommended ? ' (recomendada)' : ''}${effect ? ` → ${cut(effect, ITEM_CHARS)}` : ''}`
  })
  return `pergunta: ${cut(q.text, ASK_CHARS)}${q.why ? ` (por quê: ${cut(q.why, ASK_CHARS)})` : ''}${options ? ` [opções: ${options.join(' | ')}]` : ''}`
}

function waitingFields(t: Thread, question: NonNullable<Thread['question']>): string {
  // not shown to the user yet, so the raw text must not reach them through the coordinator
  if (question.preparing) return part('fazendo agora', 'parada, preparando a pergunta (ela ainda não foi mostrada ao usuário)')
  const { more = [], ...first } = question
  return [
    part('fazendo agora', `parada, esperando resposta.${first.context ? ` Antes: ${cut(first.context, ASK_CHARS)}` : ''}`),
    ...[first, ...more].map((q) => ` · ${asked(q)}`),
    part('já mudou', changed(t)),
    part('a seguir', list(todosIn(t, 'pending').slice(0, LIST_ITEMS))),
    part('falta', cut(t.pending)),
    part('precisa de você', ['responder', userPart(t)].filter(Boolean).join('; '))
  ].join('')
}

/** whom the thread waits for and whom it has written to (with how much of the pair's ceiling is used) */
function links(t: Thread, all: Thread[]): string {
  const talks = Object.entries(t.peers ?? {}).map(([id, v]) => {
    const other = all.find((x) => x.id === id)
    return `"${v.title}" (${other ? pairCount(t, other) : v.sent} de ${MAX_PEER_MESSAGES})`
  })
  return [t.state === 'queued' && t.after ? part('espera', `"${t.after.title}"`) : '', talks.length ? part('conversa com', talks.join(', ')) : ''].join('')
}

/** One line per thread in the coordinator's prompt. */
export function threadLine(t: Thread, now: number, all: Thread[] = []): string {
  const head = (state: string) => `- "${t.title}" (${AGENT_NAMES[t.agent]}, ${state})`
  const goal = part('objetivo', cut(t.objective))
  if (t.state === 'waiting' && t.question) return `${head('AGUARDANDO O USUÁRIO')}${goal}${waitingFields(t, t.question)}${links(t, all)}`
  if (t.retired) {
    return head(t.retired.reason === 'superseded' ? `substituída${t.retired.byTitle ? ` por "${t.retired.byTitle}"` : ''}` : 'descartada')
  }
  const minutes = minutesSince(t, now)
  // a finished thread keeps its goal only while it may still take a complement
  if (t.state === 'done') return `${head('done')}${doneFields(t)}${minutes < RECENT_MIN ? `${goal}${age(minutes)}` : ''}${links(t, all)}`
  return `${head(t.state === 'interrupted' ? 'INTERROMPIDA, pode ser retomada' : t.state)}${goal}${openFields(t)}${links(t, all)}${age(minutes)}`
}
