// What the phone lists and shows about projects and threads. Pure.
import { stripQuestion } from '../../../shared/ask-question.ts'
import type { AskQuestion } from '../../../shared/ask-types.ts'
import type { Message, Project, Thread, ThreadState } from '../../../shared/types.ts'

export const STATE_LABEL: Record<ThreadState, string> = {
  queued: 'na fila',
  running: 'rodando',
  waiting: 'aguardando você',
  done: 'concluída',
  failed: 'falhou',
  interrupted: 'interrompida',
  cancelled: 'cancelada'
}

/** the same rule as the desktop's needsUser, which lives in a component the phone does not load */
export const needsYou = (t: Thread): boolean => t.state === 'waiting' || !!t.approval || (t.state === 'done' && !!t.pending)

export type ThreadMarkKind = 'waiting' | 'running' | 'idle'

/** what the mark beside a thread shows; waiting for you wins over running */
export const threadMark = (t: Thread): ThreadMarkKind =>
  needsYou(t) ? 'waiting' : t.state === 'running' ? 'running' : 'idle'

export const stateLabel = (t: Thread): string =>
  t.approval ? 'aguardando você' : STATE_LABEL[t.state]

const rank = (t: Thread): number => (needsYou(t) ? 0 : t.state === 'running' || t.state === 'queued' ? 1 : 2)

/** those that need you, then the running ones, then the rest; newest first inside each group */
export const sortThreads = (threads: Thread[]): Thread[] =>
  threads.filter(t => !t.retired).sort((a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt))

export const waitingCount = (p: Project): number => p.threads.filter(t => !t.retired && needsYou(t)).length

/** what a computer shows from outside: something running there, and how many threads wait for you */
export const machineMarks = (projects: Project[]): { running: boolean; waiting: number } => {
  const shown = activeProjects(projects)
  return {
    running: shown.some(p => !!p.busy || p.threads.some(t => !t.retired && threadMark(t) === 'running')),
    waiting: shown.reduce((n, p) => n + waitingCount(p), 0)
  }
}

export const activeProjects = (projects: Project[]): Project[] =>
  projects.filter(p => !p.archivedAt).sort((a, b) => waitingCount(b) - waitingCount(a))

export function threadQuestions(t: Thread): AskQuestion[] {
  // a question still being completed is not the user's to answer yet
  if (t.state !== 'waiting' || !t.question || t.question.preparing) return []
  const { more, ...first } = t.question
  return [first, ...(more ?? [])]
}

/** the question lines are replaced by the answer card */
export const messageText = (m: Message): string =>
  m.author === 'agent' || m.author === 'coordinator' ? stripQuestion(m.text) : m.text

export const TOOL_NAMES: Record<string, string> = {
  Bash: 'rodar um comando',
  Edit: 'editar um arquivo',
  Write: 'criar ou sobrescrever um arquivo',
  NotebookEdit: 'editar um notebook',
  WebFetch: 'abrir uma página da web',
  WebSearch: 'pesquisar na web'
}
