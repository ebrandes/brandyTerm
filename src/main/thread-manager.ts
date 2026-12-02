// The thread manager: decides when threads talk to each other and unties threads that wait on
// one another. Fixed rules first, at no cost (a thread that waited on another by name is woken
// when it finishes); a cheap model turn only for knots, watcher alerts and pairs out of messages.
// Every act is a note in the coordinator chat. It never cancels, retires nor opens threads.
import type { Attachment, Message, Project, Thread } from '../shared/types.ts'
import { MAX_PEER_MESSAGES, PEER_TEXT_MAX, pairCount } from '../shared/thread-peer.ts'
import { findKnot, released } from '../shared/thread-knots.ts'
import { enqueueMessage } from './message-queue.ts'
import { matchThread } from './thread-match.ts'
import { diagLog } from './diag-log.ts'
import { managerPrompt, parseManagerPlan, type ManagerPlan } from './thread-manager-prompt.ts'

export type ManageEvent =
  | { kind: 'finished'; thread: Thread }
  | { kind: 'alert'; thread: Thread }
  | { kind: 'limit'; from: Thread; to: Thread }

export interface ManagerHost {
  state: { projects: Project[] }
  msg(author: Message['author'], text: string, extra?: Partial<Message>): Message
  sendToThread(p: Project, threadId: string, text: string, atts: Attachment[]): void
  pump(p: Project): void
  touch(): void
}

export interface ManagerDeps {
  /** the "gerente de threads" setting (on by default) */
  enabled(): boolean
  /** one cheap model call; null when it failed or there is no model */
  ask(p: Project, prompt: string): Promise<string | null>
  now?: () => number
}

/** model turns per project per hour */
export const MANAGER_PER_HOUR = 5
const HOUR = 3_600_000
const SHOWN = 300
export const MANAGER_HEAD = '[Mensagem do gerente de threads]'

export interface Manager {
  manage(p: Project, e: ManageEvent): void
  /** looks for a knot without an event: at startup, for the threads left waiting before it */
  check(p: Project): void
  /** resolves when the model turns in flight are over (tests) */
  idle(): Promise<void>
}

const short = (s: string): string => {
  const one = s.replace(/\s+/g, ' ')
  return one.length > SHOWN ? `${one.slice(0, SHOWN)}…` : one
}

export function managerText(text: string): string {
  return `${MANAGER_HEAD}\n${text.trim().slice(0, PEER_TEXT_MAX)}\n\n(Use o que serve ao seu objetivo. Se precisar falar com outra thread, use message_thread; se faltar algo do usuário, encerre com PENDENTE:.)`
}

/** Hands a message to a thread the way its state allows; a note for the chat, or undefined when it cannot take one. */
export function deliver(host: ManagerHost, p: Project, t: Thread, text: string): string | undefined {
  if (t.retired || t.agent === 'antigravity') return undefined
  if (t.state === 'failed' || t.state === 'cancelled' || t.state === 'interrupted') return undefined
  if (t.state === 'done' && !t.sessionId) return undefined
  const body = managerText(text)
  if (t.state === 'waiting') {
    // a turn now would drop its question: the message goes after the user's answer
    enqueueMessage(t, { text: body })
    return `Gerente → “${t.title}” (vai depois da sua resposta): ${short(text)}`
  }
  if (t.state === 'done') {
    // the pump starts it when there is room, like a message between threads
    enqueueMessage(t, { text: body })
    host.pump(p)
  } else {
    host.sendToThread(p, t.id, body, [])
  }
  return `Gerente → “${t.title}”: ${short(text)}`
}

/** One more round trip for a pair out of messages, once per pair. */
function extend(a: Thread, b: Thread): boolean {
  if (a.peers?.[b.id]?.extra || b.peers?.[a.id]?.extra) return false
  if (pairCount(a, b) < MAX_PEER_MESSAGES) return false
  const mine = a.peers?.[b.id]
  const theirs = b.peers?.[a.id]
  // two messages back: the shared count drops from the ceiling
  let give = 2
  if (mine && give) {
    const d = Math.min(give, mine.sent)
    a.peers![b.id] = { ...mine, sent: mine.sent - d, extra: true }
    give -= d
  }
  if (theirs) b.peers![a.id] = { ...theirs, sent: theirs.sent - Math.min(give, theirs.sent), extra: true }
  return true
}

export function createManager(host: ManagerHost, deps: ManagerDeps): Manager {
  const now = deps.now ?? Date.now
  const seen = new Set<string>()
  const runs = new Map<string, number[]>()
  const flying = new Set<string>()
  const pending: Promise<void>[] = []

  const note = (p: Project, text: string, threads: string[]) => {
    p.messages.push(host.msg('system', text, threads.length ? { threads } : undefined))
  }

  /** fixed rule: threads that wait on `done` by name are told it finished */
  function release(p: Project, done: Thread): boolean {
    let any = false
    for (const t of released(p.threads, done)) {
      const key = `release:${t.id}:${done.id}:${done.runAt ?? done.updatedAt}`
      if (seen.has(key)) continue
      seen.add(key)
      const what = done.summary ? ` Resumo dela: ${done.summary}` : ''
      const line = deliver(host, p, t, `A thread “${done.title}”, que você esperava, terminou.${what} Use read_thread("${done.title}") para ver o resultado e continue o que dependia dela.`)
      if (line) {
        note(p, line, [t.id, done.id])
        any = true
      }
    }
    return any
  }

  function budget(p: Project): boolean {
    const t = now()
    const recent = (runs.get(p.id) ?? []).filter((x) => t - x < HOUR)
    runs.set(p.id, recent)
    return recent.length < MANAGER_PER_HOUR && !flying.has(p.id)
  }

  function apply(p: Project, plan: ManagerPlan): void {
    const live = p.threads.filter((t) => !t.retired)
    const find = (title: string) => {
      const m = matchThread(live, title, () => true)
      return 'thread' in m ? m.thread : undefined
    }
    const lines: string[] = []
    const ids = new Set<string>()
    for (const m of plan.messages) {
      const t = find(m.to)
      const line = t && deliver(host, p, t, m.text)
      if (!line) continue
      lines.push(line)
      ids.add(t.id)
    }
    for (const x of plan.extend) {
      const a = find(x.a)
      const b = find(x.b)
      if (!a || !b || a === b || !extend(a, b)) continue
      lines.push(`Gerente: liberou mais uma rodada de mensagens entre “${a.title}” e “${b.title}”.`)
      ids.add(a.id).add(b.id)
      // they were told the limit was over: each one hears it can write again
      for (const [x, y] of [[a, b], [b, a]] as const) {
        const told = deliver(host, p, x, `Liberei mais uma rodada de mensagens com a thread “${y.title}”. Se ainda falta acertar algo com ela, mande com message_thread("${y.title}", ...); se não falta nada, siga.`)
        if (told) lines.push(told)
      }
    }
    const head = plan.note ? `Gerente de threads: ${plan.note}` : ''
    const ask = plan.user ? `**Gerente de threads precisa de você:** ${plan.user}` : ''
    const text = [head, ...lines, ask].filter(Boolean).join('\n\n')
    if (text && (lines.length || ask)) note(p, text, [...ids])
    diagLog('runs', 'info', 'manager', { project: p.id, messages: plan.messages.length, sent: lines.length, user: !!plan.user })
  }

  function think(p: Project, key: string, reason: string, focus: Thread[]): void {
    if (seen.has(key) || !budget(p)) return
    seen.add(key)
    flying.add(p.id)
    runs.get(p.id)!.push(now())
    let ok = false
    const job = deps
      .ask(p, managerPrompt(p, reason, focus, now()))
      .then((text) => {
        const plan = text ? parseManagerPlan(text) : undefined
        if (!plan) {
          diagLog('runs', 'warn', 'manager', { project: p.id, error: text ? 'resposta sem JSON' : 'sem resposta' })
          return
        }
        ok = true
        // the project may be gone, or the user may have turned the manager off meanwhile
        if (!deps.enabled() || !host.state.projects.includes(p)) return
        apply(p, plan)
      })
      .catch((err: unknown) => diagLog('runs', 'warn', 'manager', { project: p.id, error: String(err) }))
      .finally(() => {
        flying.delete(p.id)
        // a failed turn may be tried again by the next event; a good one looks at what changed meanwhile
        if (!ok) seen.delete(key)
        else {
          if (key.startsWith('knot:')) p.managerKnot = key
          check(p)
        }
        host.touch()
      })
    pending.push(job)
  }

  /** the knot of the project, if there is one the model has not seen yet */
  function check(p: Project): void {
    if (p.demo || !deps.enabled()) return
    const knot = findKnot(p.threads)
    if (!knot || p.managerKnot === `knot:${knot.signature}`) return
    const waits = knot.edges.map(([a, b]) => `“${a.title}” espera “${b.title}”`).join('; ')
    think(p, `knot:${knot.signature}`, `${knot.threads.length} threads paradas esperando${waits ? `: ${waits}` : ' o usuário ou umas às outras'}. Veja se alguma tem o que a outra precisa e desate a espera.`, knot.threads)
  }

  function manage(p: Project, e: ManageEvent): void {
    if (p.demo || !deps.enabled()) return
    if (e.kind === 'finished') {
      if (release(p, e.thread)) host.touch()
      check(p)
    } else if (e.kind === 'alert') {
      const t = e.thread
      think(p, `alert:${t.id}:${t.watch?.since ?? t.runAt}`, `O olheiro marcou a thread “${t.title}”: ${t.watch?.detail ?? 'parece presa'}. Decida se uma instrução técnica curta a destrava; cancelar é com o usuário.`, [t])
    } else {
      const { from, to } = e
      const pair = [from.id, to.id].sort().join('+')
      think(p, `limit:${pair}:${from.runAt ?? ''}`, `As threads “${from.title}” e “${to.title}” bateram o limite de ${MAX_PEER_MESSAGES} mensagens entre si. Decida se liberam mais uma rodada (extend) ou se o usuário decide.`, [from, to])
    }
  }

  return {
    manage,
    check: (p) => {
      check(p)
      host.touch()
    },
    idle: async () => {
      while (pending.length) await pending.shift()
    }
  }
}
