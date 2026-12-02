// A turn that ended "well" with the work still going: nothing will wake the thread up, so it is
// not done. It stays interrupted, with the reason and a way to resume.
import { promisesContinuation } from '../shared/continuation.ts'
import type { Message, Thread } from '../shared/types.ts'
import type { AgentEvent } from './adapters/types.ts'

type Done = Extract<AgentEvent, { kind: 'done' }>

const running = (done: Done): string => (done.background ?? []).join('; ').slice(0, 200)

/** Why the thread stopped halfway; undefined when it did not. */
export function halfway(t: Thread, done: Done): string | undefined {
  const tasks = running(done)
  if (promisesContinuation(done.text)) return `o agente disse que continuaria depois${tasks ? ` (em segundo plano: ${tasks})` : ''}`
  if (done.text.trim()) return undefined
  if (tasks) return `ainda havia tarefa em segundo plano (${tasks})`
  const step = t.todos.find((x) => x.status === 'in_progress')
  return step && `a etapa “${step.text}” ficou em andamento`
}

export function stoppedHalfway(t: Thread, why: string, msg: (author: Message['author'], text: string) => Message): void {
  t.state = 'interrupted'
  t.resolved = false
  t.pending = undefined
  t.summary = undefined
  t.note = `Parou no meio: ${why}`
  t.messages.push(msg('system', `${t.note}. Nada vai continuar sozinho: use Retomar para seguir de onde parou.`))
}

/** A finished answer given with something still running says so. */
export function leftRunning(done: Done): string | undefined {
  const tasks = running(done)
  return tasks ? `Ainda rodava em segundo plano quando o turno foi encerrado: ${tasks}` : undefined
}
