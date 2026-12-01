import type { Thread, Todo } from '../shared/types.ts'

/** What a new session needs to pick up a thread whose session ran out of context. Short on purpose. */
const MAX = 1500
const FILES = 15
const TASKS = 12
const CLIP = 90
/** kept free for the file list when there is one */
const FILES_ROOM = 400

const RESUME =
  'A sessão anterior ficou sem contexto. Antes de editar, rode git status e git diff e confira o que já está feito; não refaça o que estiver pronto; siga a partir da tarefa em andamento. Leia arquivos grandes por trechos.'
const LABEL: Record<Todo['status'], string> = { completed: 'feita', in_progress: 'em andamento', pending: 'a fazer' }

const head = (s: string) => (s.length > CLIP ? s.slice(0, CLIP - 1) + '…' : s)
/** the end of a path is what identifies it */
const tail = (s: string) => (s.length > CLIP ? '…' + s.slice(1 - CLIP) : s)

/** The lines that fit in `room`, taken in the order given. */
function fit(lines: string[], room: number): string[] {
  const kept: string[] = []
  for (const line of lines) {
    room -= line.length + 1
    if (room < 0) break
    kept.push(line)
  }
  return kept
}

export function buildHandoff(t: Thread): string {
  const tasks = t.tasks?.length ? t.tasks : t.todos
  // a new session that ran out before listing anything keeps what the earlier one left
  if (!tasks.length && t.handoff) return t.handoff
  const files = [...(t.files ?? [])].sort((a, b) => b.at.localeCompare(a.at)).slice(0, FILES)
  const parts = [RESUME]
  const budget = () => MAX - parts.join('\n\n').length - 2
  if (tasks.length) {
    // when they do not all fit, the open ones matter most; of the finished ones, the latest
    const lines = tasks.map((x, i) => ({ i, done: x.status === 'completed', text: `- [${LABEL[x.status]}] ${head(x.text)}` }))
    const done = lines.filter((l) => l.done)
    const first = [...lines.filter((l) => !l.done), ...[...done].reverse()].slice(0, TASKS)
    const title = `Tarefas (${done.length} de ${tasks.length} feitas):`
    const room = budget() - title.length - (files.length ? FILES_ROOM : 0)
    const count = fit(first.map((l) => l.text), room).length
    const kept = first.slice(0, count).sort((a, b) => a.i - b.i)
    parts.push([title, ...kept.map((l) => l.text)].join('\n'))
  }
  if (files.length) {
    const title = 'Arquivos já alterados (mais recentes primeiro):'
    parts.push([title, ...fit(files.map((f) => `- ${tail(f.path)}`), budget() - title.length)].join('\n'))
  }
  return parts.join('\n\n')
}
