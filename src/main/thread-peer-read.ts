// The `read_thread` gateway tool: a thread reads what another thread of its project did.
import type { ApplyItem } from '../shared/apply-queue.ts'
import type { Project, Thread } from '../shared/types.ts'
import { matchThread } from './thread-match.ts'

const REPLY_MAX = 4000
const FILES_MAX = 30
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)
const line = (s: string) => s.replace(/\s+/g, ' ').trim()

const finalReply = (t: Thread): string => t.messages.findLast((m) => m.author === 'agent' && !m.plan)?.text ?? ''

/** `read_thread` without a title: the other threads of the project, one line each */
function listOthers(p: Project, from: Thread): string {
  const others = p.threads.filter((t) => t.id !== from.id && !t.retired)
  if (!others.length) return 'Não há outras threads neste projeto.'
  const rows = others.map((t) => `- “${t.title}” (${t.agent}, ${t.state})${t.summary ? `: ${cut(line(t.summary), 160)}` : ''}`)
  return `Outras threads do projeto:\n${rows.join('\n')}\n\nChame read_thread com title para ver o trabalho de uma.`
}

/** the worktrees `t` put in the apply queue, with the command that shows what each changed */
function worktrees(t: Thread, items: ApplyItem[]): string[] {
  return items
    .filter((i) => i.threadId === t.id)
    .map((i) => `- ${i.worktree} (branch ${i.branch}, ${i.status}): git -C "${i.worktree}" diff ${i.base}..${i.head}`)
}

export function readThread(p: Project, from: Thread, args: Record<string, unknown>, applyItems: ApplyItem[]): string {
  const title = typeof args.title === 'string' ? args.title.trim() : ''
  if (!title) return listOthers(p, from)
  const m = matchThread(p.threads, title, (t) => t.id !== from.id && !t.retired)
  if ('error' in m) {
    const names = m.candidates.map((t) => `“${t.title}”`).join(', ')
    throw new Error(m.error === 'ambiguous' ? `Mais de uma thread combina com “${title}”: ${names}. Use o título exato.` : `Não achei a thread “${title}”. Chame read_thread sem title para listar as threads.`)
  }
  const t = m.thread
  const files = (t.files ?? []).slice(-FILES_MAX).map((f) => `${f.path} (${f.op === 'write' ? 'criado' : 'editado'})`)
  const trees = worktrees(t, applyItems)
  const reply = finalReply(t)
  return [
    `Thread “${t.title}” (${t.agent}, ${t.state})`,
    `Objetivo: ${cut(t.objective, 1000)}`,
    t.summary ? `Resumo: ${cut(t.summary, 600)}` : '',
    t.pending ? `Pendente: ${cut(t.pending, 400)}` : '',
    reply ? `Última resposta:\n${cut(reply, REPLY_MAX)}` : '',
    files.length ? `Arquivos alterados: ${files.join(', ')}` : '',
    trees.length ? `Worktrees na fila de aplicação (veja o diff com o comando):\n${trees.join('\n')}` : '',
    t.state === 'running' ? 'Ela ainda está rodando: o que você vê pode estar incompleto.' : ''
  ].filter(Boolean).join('\n')
}
