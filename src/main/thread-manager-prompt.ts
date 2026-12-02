// What the thread manager's model reads and answers. The rules are fixed text (prefix cache);
// the project's state goes after them.
import type { Project, Thread } from '../shared/types.ts'
import { MAX_PEER_MESSAGES, PEER_TEXT_MAX } from '../shared/thread-peer.ts'
import { awaitsUser } from '../shared/thread-knots.ts'
import { threadLine } from './thread-status.ts'

/** messages one manager turn may send */
export const MANAGER_MAX_MESSAGES = 4
const DETAIL_CHARS = 1500
const LISTED = 15

export const MANAGER_RULES = `Você é o gerente de threads de um projeto no BrandyTerm. As threads são agentes que trabalham em paralelo; o coordenador conversa com o usuário e abre as threads. O seu papel é técnico: fazer as threads se comunicarem quando uma tem o que a outra precisa, e desatar esperas cruzadas, para o usuário não ter de copiar e colar entre elas.
Responda SOMENTE com um objeto JSON: {"note": string, "messages": [{"to": string, "text": string}], "extend": [{"a": string, "b": string}], "user": string}. Sem texto fora do JSON.

Regras:
- "messages": mensagens que você manda às threads, no máximo ${MANAGER_MAX_MESSAGES}. "to" é o título exato da thread. Mande só quando o conteúdo já existe (um texto pronto, um arquivo citado, uma decisão já tomada, uma entrega feita) e outra thread precisa dele, ou quando uma thread está presa e uma instrução técnica curta a destrava. O "text" se explica sozinho (a thread não vê as outras): diga de qual thread vem o conteúdo, o que fazer com ele e, se for um arquivo, o caminho para ela mesma ler. Até ${PEER_TEXT_MAX} caracteres.
- Prefira agir: tudo o que não é decisão do usuário se resolve com mensagens. "user" fica só com o que sobra.
- Casos típicos:
  - Uma thread diz "precisa de você: colar na thread X o texto do arquivo Y": mande você a X a instrução de ler Y. O usuário não cola nada.
  - Uma thread diz que não mandou algo a outra porque a outra "espera uma resposta sua": mande a ela enviar agora com message_thread; o app guarda a mensagem e entrega logo depois da resposta do usuário.
  - Uma thread espera a entrega de outra que já terminou: mande ela ler o resultado com read_thread e seguir.
- Quem recebe: thread "done" (mesmo com pendência) recebe e volta a trabalhar na hora; thread em execução recebe no meio do turno; thread AGUARDANDO O USUÁRIO recebe só depois da resposta dele, sem perder a pergunta. Mande para todas elas quando o conteúdo for útil.
- Nunca decida no lugar do usuário: gosto, produto, custo, aprovar ou recusar entrega, escolher entre opções que a thread ofereceu. Isso vai em "user".
- "user": quando houver algo que só o usuário decide, uma pergunta única e curta que junta as esperas, dizendo qual resposta destrava qual thread e em que ordem. Vazio quando nada depende dele.
- "extend": só quando um par de threads bateu o limite de ${MAX_PEER_MESSAGES} mensagens e falta pouco para o acordo; libera uma rodada extra, uma vez por par.
- Não repita mensagens que as threads já trocaram nem mande a mesma coisa a uma thread que já tem a informação.
- "note": 1 ou 2 frases para o chat do coordenador dizendo o que você fez e por quê, em português, sem jargão interno.
- Sem nada útil a fazer: messages=[], extend=[], user="" e uma note curta.`

const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n)}…` : s)

/** the last thing the thread said, where it explains what it waits for */
function detail(t: Thread): string {
  const last = t.messages.findLast((m) => m.author === 'agent' && !m.plan)?.text ?? ''
  return `### "${t.title}" (${reach(t)})\n${clip(last.trim(), DETAIL_CHARS) || '(sem resposta)'}`
}

/** when a message to the thread is read: what the model needs to pick who gets what */
function reach(t: Thread): string {
  if (t.state === 'waiting') return 'AGUARDANDO O USUÁRIO: recebe mensagens só depois da resposta dele'
  if (t.state === 'done') return `terminou${t.pending ? ' com pendência' : ''}: recebe mensagens e volta a trabalhar na hora`
  if (t.state === 'running' || t.state === 'queued') return 'em execução: recebe mensagens agora'
  return `${t.state}: não recebe mensagens`
}

export function managerPrompt(p: Project, reason: string, focus: Thread[], now: number): string {
  const live = p.threads.filter((t) => !t.retired)
  const listed = [...live].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, LISTED)
  const shown = [...new Set([...focus, ...live.filter(awaitsUser)])].slice(0, 6)
  return [
    `Projeto: ${p.name}`,
    `Motivo desta chamada: ${reason}`,
    `Threads (mais recentes primeiro):\n${listed.map((t) => threadLine(t, now, live)).join('\n')}`,
    shown.length ? `Última resposta das threads paradas ou em foco:\n${shown.map(detail).join('\n\n')}` : ''
  ]
    .filter(Boolean)
    .join('\n\n')
}

export interface ManagerPlan {
  note: string
  messages: { to: string; text: string }[]
  extend: { a: string; b: string }[]
  user: string
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** The model's JSON, tolerant to a code fence or a word around it; undefined when there is none. */
export function parseManagerPlan(text: string): ManagerPlan | undefined {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return undefined
  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>
  } catch {
    return undefined
  }
  const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])
  return {
    note: str(raw.note),
    messages: list(raw.messages)
      .map((m) => ({ to: str(m.to), text: str(m.text) }))
      .filter((m) => m.to && m.text)
      .slice(0, MANAGER_MAX_MESSAGES),
    extend: list(raw.extend)
      .map((m) => ({ a: str(m.a), b: str(m.b) }))
      .filter((m) => m.a && m.b),
    user: str(raw.user)
  }
}
