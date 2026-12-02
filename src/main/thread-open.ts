// The `open_thread` gateway tool: a thread hands work to a new thread of its project, without a
// coordinator turn. Before it, a thread could only tell the user to open one by hand.
import { randomUUID } from 'node:crypto'
import { MAX_ACTIVE_THREADS, type AgentId, type Message, type Project, type Thread } from '../shared/types.ts'
import type { PlannedTask } from './coordinator.ts'
import { routeThreadTasks } from './route-tasks.ts'

export interface OpenHost {
  state: { projects: Project[] }
  installed(): Map<AgentId, string[]>
  msg(author: Message['author'], text: string, extra?: Partial<Message>): Message
  createThread(p: Project, task: PlannedTask, requestId: string): Thread
  pump(p: Project): void
}

export type Route = (tasks: PlannedTask[], p: Project) => Promise<PlannedTask[]>

/** threads one turn of a thread may open: the same ceiling as a coordinator plan */
const PER_TURN = MAX_ACTIVE_THREADS
const TIERS = ['leve', 'padrao', 'pesado'] as const

const opened = new WeakMap<Thread, { turn?: string; count: number }>()

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

export async function openFromThread(host: OpenHost, projectId: string, threadId: string, args: Record<string, unknown>, route?: Route): Promise<string> {
  const p = host.state.projects.find((x) => x.id === projectId)
  const from = p?.threads.find((x) => x.id === threadId)
  if (!p || !from) throw new Error('Não achei a thread que fez o pedido.')
  if (from.agent === 'antigravity') throw new Error('Esta thread é só leitura e não abre outras.')
  const title = str(args.title).slice(0, 60)
  const objective = str(args.objective)
  if (!title) throw new Error('Informe o título da nova thread em "title".')
  if (!objective) throw new Error('Informe o objetivo da nova thread em "objective".')
  const installed = host.installed()
  const agent = (str(args.agent) || from.agent) as AgentId
  if (!installed.has(agent)) throw new Error(`O agente "${agent}" não está instalado. Disponíveis: ${[...installed.keys()].join(', ')}.`)
  const tier = TIERS.find((t) => t === args.tier) ?? 'padrao'
  const count = opened.get(from)?.turn === from.runAt ? opened.get(from)!.count : 0
  if (count >= PER_TURN) throw new Error(`Esta thread já abriu ${PER_TURN} threads neste turno. Diga ao usuário o que ficou de fora.`)
  // counted before the await, so calls made side by side cannot pass the ceiling
  opened.set(from, { turn: from.runAt, count: count + 1 })
  const planned: PlannedTask = { title, objective, agent, tier, effort: 'medium', why: `aberta pela thread “${from.title}”` }
  const apply: Route = route ?? ((tasks, q) => routeThreadTasks(tasks, { kind: 'none', text: objective }, q, installed))
  const [task] = await apply([planned], p)
  const t = host.createThread(p, task, randomUUID())
  p.messages.push(host.msg('system', `A thread “${from.title}” abriu a thread “${t.title}”.`, { threads: [t.id] }))
  host.pump(p)
  const status = t.state === 'queued' ? `na fila (${MAX_ACTIVE_THREADS} em paralelo); começa sozinha quando abrir vaga` : 'rodando'
  return `Thread “${t.title}” aberta: ${status}. Não peça ao usuário para abrir nem para colar nada; siga e encerre com RESUMO dizendo que ela foi aberta.`
}
