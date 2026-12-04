import { ASK_RULE } from './ask-rule.ts'
import type { AgentId, Effort, Project, Thread, Tier } from '../shared/types.ts'
import { AGENT_NAMES, MAX_TASKS_PER_TURN } from '../shared/types.ts'
import { MEMORY_REL, MEMORY_RULES, MEMORY_SCHEMA, STABLE_UNCHANGED, parseNotes, stableBlock, threadBlock, volatileBlock, type MemoryNote } from './memory.ts'
import { COORDINATOR_RULES, REPLY_FORMAT } from './coordinator-rules.ts'
import { threadLine } from './thread-status.ts'

export interface PlannedTask {
  title: string
  objective: string
  agent: AgentId
  model?: string
  effort: Effort
  /** the coordinator's level for /rota; absent when it gave none */
  tier?: Tier
  /** set by /rota: `pesado+` */
  boost?: boolean
  /** set by /rota: the planning phase's model and effort */
  plan?: { model: string; effort: Effort }
  why?: string
  skill?: string
  /** exact title of an interrupted/failed thread this task takes over; the old one is set aside */
  replaces?: string
  /** title of another task of this plan (or of a thread) that must finish before this one starts */
  after?: string
}

export interface Answer {
  threadTitle: string
  text: string
}

export interface Plan {
  reply: string
  tasks: PlannedTask[]
  answers: Answer[]
  /** questions for threads (title + question); the thread's reply comes back to the coordinator */
  ask: Answer[]
  /** interrupted threads to continue, with the message that resumes each */
  resume: Answer[]
  /** what completes or corrects a request that already has a thread, instead of a new task */
  forward: Answer[]
  /** pending threads the synthesis judged done: text = what the user may check */
  close: Answer[]
  /** pending threads the synthesis judged to really need the user: text = why */
  keep: Answer[]
  /** notes for the project memory */
  memory: MemoryNote[]
  /** the answer was not the JSON asked for: nothing in it can run */
  invalid?: boolean
}

const REPLY_LIST = {
  type: 'array',
  items: {
    type: 'object',
    properties: { threadTitle: { type: 'string' }, text: { type: 'string' } },
    required: ['threadTitle', 'text']
  }
}

export const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    memory: MEMORY_SCHEMA,
    answers: REPLY_LIST,
    ask: REPLY_LIST,
    resume: REPLY_LIST,
    forward: REPLY_LIST,
    close: REPLY_LIST,
    keep: REPLY_LIST,
    tasks: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          objective: { type: 'string' },
          agent: { type: 'string', enum: ['claude', 'codex', 'antigravity'] },
          model: { type: 'string' },
          effort: { type: 'string', enum: ['low', 'medium', 'high'] },
          tier: { type: 'string', enum: ['leve', 'padrao', 'pesado'] },
          why: { type: 'string' },
          skill: { type: 'string' },
          replaces: { type: 'string' },
          after: { type: 'string' }
        },
        required: ['title', 'objective', 'agent', 'effort']
      }
    }
  },
  required: ['reply', 'tasks']
}

/** the last 12 threads, plus older ones still open (waiting or interrupted) so they can be resumed */
function listedThreads(threads: Thread[]): Thread[] {
  const recent = threads.slice(-12)
  const open = threads.slice(0, -12).filter((t) => !t.retired && (t.state === 'waiting' || t.state === 'interrupted'))
  return [...open, ...recent]
}

/** the last chat lines, for a coordinator session that was just restarted */
function recentChat(project: Project): string {
  const lines = project.messages
    .filter((m) => (m.author === 'user' || m.author === 'coordinator') && m.text.trim())
    .slice(-6)
    .map((m) => `${m.author === 'user' ? 'Usuário' : 'Você'}: ${m.text.replace(/\s+/g, ' ').slice(0, 300)}`)
  return lines.length ? `\nConversa recente (sua sessão foi reiniciada; a memória acima guarda o resto):\n${lines.join('\n')}\n` : ''
}

export interface PlanPromptOptions {
  /** false when the rules already went as system prompt (Claude) */
  rules?: boolean
  /** false when this session already holds the memory's stable part as it is now */
  stable?: boolean
}

/**
 * One coordinator message, from what changes least to what changes most, so that two calls
 * share the longest possible prefix: rules, project, memory, chat, threads, processes, message.
 */
export function buildPlanPrompt(project: Project, available: AgentId[], userText: string, skills: string[] = [], fresh = false, now = Date.now(), options: PlanPromptOptions = {}): string {
  const { rules = true, stable = true } = options
  const procs = project.processes.length
    ? project.processes.map((x) => `- ${x.name}: \`${x.command}\` (${x.state}${x.ports.length ? `, portas ${x.ports.join(', ')}` : ''})`).join('\n')
    : '(nenhum)'
  const threads = project.threads.length ? listedThreads(project.threads).map((t) => threadLine(t, now, project.threads)).join('\n') : '(nenhuma)'
  const root = project.path
  const context = [
    `Projeto: "${project.name}". Pasta: ${root}.`,
    `Agentes disponíveis: ${available.map((a) => AGENT_NAMES[a]).join(', ')} (ids: ${available.join(', ')}).`,
    ...(skills.length ? [`Skills: ${skills.join(', ')}.`] : [])
  ].join('\n')
  const blocks = [
    rules ? COORDINATOR_RULES : '',
    context,
    root ? (stable ? stableBlock(root) : STABLE_UNCHANGED) : '',
    root ? volatileBlock(root) : '',
    fresh ? recentChat(project).trim() : '',
    `Threads atuais:\n${threads}`,
    `Processos do projeto:\n${procs}`,
    `Mensagem do usuário:\n${userText}`
  ]
  return blocks.filter(Boolean).join('\n\n')
}

/** past this, an answer keeps its start (what changed) and its end (what is missing, the closing lines) */
const HEAD_CHARS = 900
const TAIL_CHARS = 1500
const excerpt = (text: string): string =>
  text.length > HEAD_CHARS + TAIL_CHARS ? `${text.slice(0, HEAD_CHARS)}\n[…]\n${text.slice(-TAIL_CHARS)}` : text

const CLOSE_KEEP_RULE = `Para cada thread marcada PENDENTE, decida e liste pelo título exato, no formato "close": [{"threadTitle","text"}], "keep": [{"threadTitle","text"}]: em "close" se o que falta é só revisão, teste ou conferência, ou não bloqueia de verdade (text = o que vale conferir, curto); em "keep" se precisa mesmo do usuário (pergunta, decisão, acesso, bloqueio; text = o motivo, curto).`

export function buildSynthesisPrompt(done: Thread[], root?: string | null, stable = true): string {
  const line = (t: Thread): string => {
    const state = t.state === 'interrupted' ? 'PAROU NO MEIO, pode ser retomada' : t.state
    const mark = t.pending ? `, PENDENTE: ${t.pending}` : t.resolved ? ', resolvida' : ''
    const review = t.review ? `, CONFERIR: ${t.review}` : ''
    return `### ${t.title} (${AGENT_NAMES[t.agent]}, ${state}${mark}${review})\n${excerpt(t.messages.at(-1)?.text ?? t.summary ?? '(sem resultado)')}`
  }
  const body = done.map(line).join('\n\n')
  const decide = done.some((t) => t.pending) ? `\n${CLOSE_KEEP_RULE}` : ''
  return `As threads do pedido terminaram. Em "reply", escreva para quem só vai ler o coordenador: o desfecho numa frase e itens, só os que tiverem conteúdo: **O que mudou:**, **Onde:**, **Verificado:** (ou "não verificado"), **Falta:**, **Precisa de você:** (aprovar; só o que bloqueia), **Próximo passo:** (o que pedir). Linguagem clara, sem jargão interno, IDs ou processo; não repita as threads. Se uma falhou, o resultado é parcial. tasks=[]. Somente JSON.
Esta síntese não executa nada: não diga que abriu ou delegou algo, nem prometa abrir.${decide}
${REPLY_FORMAT}
Atualize a memória do projeto em "memory" com o que estas threads descobriram ou decidiram.
${MEMORY_RULES}

${[root ? (stable ? stableBlock(root) : STABLE_UNCHANGED) : '', body, root ? volatileBlock(root) : ''].filter(Boolean).join('\n\n')}`
}

function extractJson(text: string): unknown {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return undefined
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return undefined
  }
}

const EFFORTS = new Set(['low', 'medium', 'high'])
const TIER_NAMES = new Set(['leve', 'padrao', 'pesado'])

/** answers, asks, resumes and forwards: entries with a title and a non-empty text */
function replyList(raw: unknown): Answer[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((a) => a && typeof a.threadTitle === 'string' && a.threadTitle.trim() && typeof a.text === 'string' && a.text.trim())
    .map((a) => ({ threadTitle: a.threadTitle, text: a.text }))
}

/** Validates the model's plan against what is really installed. The model proposes, this decides. */
export function parsePlan(
  structured: unknown,
  text: string,
  installed: Map<AgentId, string[]>
): Plan {
  const raw = (structured ?? extractJson(text)) as { reply?: unknown; tasks?: unknown } | undefined
  if (!raw || typeof raw.reply !== 'string') {
    return { reply: text.trim() || 'Não consegui interpretar a resposta do coordenador.', tasks: [], answers: [], ask: [], resume: [], forward: [], close: [], keep: [], memory: [], invalid: true }
  }
  const tasks: PlannedTask[] = []
  const fallback = [...installed.keys()][0]
  if (Array.isArray(raw.tasks)) {
    for (const t of raw.tasks.slice(0, MAX_TASKS_PER_TURN)) {
      if (!t || typeof t.title !== 'string' || typeof t.objective !== 'string') continue
      const agent: AgentId | undefined = installed.has(t.agent) ? t.agent : fallback
      if (!agent) continue
      const models = installed.get(agent) ?? []
      tasks.push({
        title: t.title.slice(0, 60),
        objective: t.objective,
        agent,
        model: typeof t.model === 'string' && models.includes(t.model) ? t.model : undefined,
        effort: EFFORTS.has(t.effort) ? t.effort : 'medium',
        tier: TIER_NAMES.has(t.tier) ? t.tier : undefined,
        why: typeof t.why === 'string' ? t.why.slice(0, 160) : undefined,
        skill: agent === 'claude' && typeof t.skill === 'string' && /^[\w:.-]{2,80}$/.test(t.skill) ? t.skill : undefined,
        replaces: typeof t.replaces === 'string' && t.replaces.trim() ? t.replaces : undefined,
        after: typeof t.after === 'string' && t.after.trim() ? t.after.trim() : undefined
      })
    }
  }
  const lists = raw as { answers?: unknown; ask?: unknown; resume?: unknown; forward?: unknown; close?: unknown; keep?: unknown; memory?: unknown }
  return {
    reply: unescapeReply(raw.reply),
    tasks,
    answers: replyList(lists.answers),
    ask: replyList(lists.ask),
    resume: replyList(lists.resume),
    forward: replyList(lists.forward),
    close: replyList(lists.close),
    keep: replyList(lists.keep),
    memory: parseNotes(lists.memory)
  }
}

export function buildThreadPrompt(project: Project, objective: string, agent: AgentId, skill?: string): string {
  if (agent === 'antigravity') return readerPrompt(project, objective)
  const plan =
    agent === 'claude'
      ? 'Crie o plano com TaskCreate (3-6 tarefas curtas) e marque cada uma com TaskUpdate (in_progress ao começar, completed ao terminar). Se voltar a uma etapa concluída, reabra-a com TaskUpdate (in_progress, motivo curto em description); em loop, mantenha "(volta N/M)" no nome da tarefa do loop.'
      : 'Mantenha um plano curto (3-6 itens) com a ferramenta de plano (update_plan) e atualize conforme avança. Se voltar a uma etapa concluída, desmarque-a no plano; em loop, mantenha "(volta N/M)" no texto do item.'
  return `Você é uma thread do BrandyTerm trabalhando no projeto indicado no fim (pasta atual). Você pode ler, rodar comandos e editar arquivos do projeto. Leitura e comandos de consulta rodam direto; comandos que alteram algo, edições e acesso à web pedem aprovação do usuário automaticamente: chame a ferramenta normalmente e espere. Se o usuário negar, siga sem aquilo ou pergunte. Serviços externos (Railway, GitHub e outros) ficam disponíveis pelas ferramentas list_connectors, connector_tools e call_connector; use só quando a tarefa precisar. Para revisar ou depender do trabalho de outra thread do projeto, use read_thread (lê o resultado e o diff) e message_thread (envia apontamentos; a resposta volta como mensagem): responda só com conteúdo e, depois de enviar, encerre o turno em vez de esperar. Por padrão, edite direto na pasta do projeto. Use uma git worktree só quando o objetivo pedir isolamento, ou quando o projeto for o próprio BrandyTerm e a mudança tocar src/main, src/preload, src/shared, package.json ou as dependências (aplicar isso reinicia o app e derruba as threads). Para levar o que você fez numa worktree à pasta principal do projeto, faça commit na worktree e chame queue_apply (o app decide: o que não reinicia o app ele aplica sozinho quando nada estiver rodando; o que reinicia espera uma aprovação do usuário): não aplique à mão, não peça confirmação para isso e nunca pergunte ao usuário se há threads rodando (app_status responde isso). Quando o usuário pedir ou aceitar uma thread nova, ou parte do trabalho couber melhor em outra, chame open_thread com um objetivo autocontido: nunca peça ao usuário para abrir uma thread ou colar um texto, nem ofereça "uma nova thread" como opção sem abri-la quando for escolhida. Faça o trabalho até o fim (inclusive rodar testes e verificar) em vez de deixar como pendente. Não encerre o turno esperando comando ou tarefa em segundo plano: espere terminar (ou confira a saída) antes da resposta final, com o plano batendo com o que foi feito.

${MEMORY_HINT}

ANTES de agir, planeje. ${plan} Trabalhe direto e em silêncio: sem narrar cada passo. Poupe contexto: leia arquivos grandes por trechos ou busca e filtre saídas longas de comandos.

${finalAnswer('', 'aprovar na fila')}

${threadEnding()}

${threadContext(project, objective, agent === 'claude' ? skill : undefined)}`
}

/** The part of a thread prompt that changes: always after the fixed instructions, the objective last. */
export function threadContext(project: Project, objective: string, skill?: string): string {
  return [
    `Projeto: "${project.name}".`,
    skill ? `Comece carregando a skill "${skill}" com a ferramenta Skill e siga o processo dela.` : '',
    project.path ? threadBlock(project.path, objective) : '',
    `Objetivo:\n${objective}`
  ]
    .filter(Boolean)
    .join('\n\n')
}

export const MEMORY_HINT = `A memória do projeto (contexto, decisões, onde ficam as coisas) está em ${MEMORY_REL}, se existir. No fim vêm os trechos dela ligados ao objetivo; leia o arquivo só se faltar contexto.`

/** What a thread answers at the end: read in the coordinator by who will not open the thread. */
const finalAnswer = (where: string, actions: string) =>
  `Ao terminar, dê uma resposta FINAL de até 12 linhas para quem só vai ler o coordenador: linguagem clara, sem jargão interno, IDs ou etapas do seu processo. Itens "-", só os que tiverem conteúdo: **O que mudou:** (efeito para quem usa, ou a conclusão), **Onde:**${where}, **Verificado:** (ou "não verificado"), **Falta:**, **Precisa de você:** (${actions}; só o que bloqueia), **Próximo passo:**. Código entre crases; de logs, só a linha decisiva.`

/** How every thread ends: a question, what stayed open, the summary line. */
const threadEnding = () => `Se faltar uma decisão do usuário que bloqueia o trabalho, NÃO adivinhe e NÃO faça a pergunta no meio do texto: encerre a resposta assim: ${ASK_RULE} Para dúvidas pequenas, escolha o padrão mais razoável e registre a suposição.

Se ficar algo que você realmente não conseguiu concluir (o usuário negou uma ação, falta acesso ou uma decisão para depois), escreva uma linha "PENDENTE: <o que falta, curto>". PENDENTE é só para bloqueio real: revisar, testar ou conferir o resultado NÃO é pendência. Se o objetivo foi cumprido por inteiro, NÃO escreva essa linha.

Se houver algo que o usuário pode querer olhar (abrir o app, ver a tela, revisar o diff), escreva uma linha "CONFERIR: <o que olhar, curto>". Ela não trava a thread; sem nada a olhar, não escreva.

Se NÃO houver pergunta, termine com uma última linha: "RESUMO: <o que mudou e se foi verificado, numa frase>". Responda no idioma do objetivo.`

/** Antigravity threads only read: nothing about commands, edits, approvals, connectors or the queue. */
const readerPrompt = (project: Project, objective: string) => `Você é uma thread do BrandyTerm trabalhando no projeto indicado no fim (pasta atual), em modo SÓ LEITURA: você abre e lê arquivos do projeto e responde. Não edite, não rode comandos, não acesse a web; essas ações são negadas. Se o objetivo exigir alguma delas, entregue o que a leitura permite (inclusive a mudança proposta, com arquivo e linha) e registre o resto em PENDENTE.

${MEMORY_HINT}

Trabalhe direto e em silêncio: sem narrar cada passo.

${finalAnswer(' (arquivos e linhas)', 'decidir, aplicar a mudança proposta')}

${threadEnding()}

${threadContext(project, objective)}`

export function extractSummary(text: string): string {
  const m = text.match(/RESUMO:\s*(.+)\s*$/im)
  if (m) return m[1].trim()
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > 200 ? flat.slice(0, 197) + '…' : flat
}

/** A thread lists what is still open with a PENDENTE: line; "nenhum"/"nada" counts as nothing. */
export function extractPending(text: string): string | undefined {
  const m = text.match(/^\s*PENDENTE:\s*(.+)$/im)
  const v = m?.[1].trim()
  if (!v || /^(nenhum|nenhuma|nada|n\/a|-)\.?$/i.test(v)) return undefined
  return v.slice(0, 240)
}

/** A thread says what the user may want to look at with a CONFERIR: line; it never holds the thread. */
export function extractReview(text: string): string | undefined {
  const m = text.match(/^\s*CONFERIR:\s*(.+)$/im)
  const v = m?.[1].trim()
  if (!v || /^(nenhum|nenhuma|nada|n\/a|-)\.?$/i.test(v)) return undefined
  return v.slice(0, 240)
}

export { extractQuestion } from '../shared/ask-question.ts'

/**
 * Some replies arrive escaped twice: the line breaks as the literal text "\\n" and code
 * fences without their backticks. Restores both so the chat renders the markdown.
 */
export function unescapeReply(text: string): string {
  if (!/\\n/.test(text)) return text
  let out = text.replace(/\\r\\n|\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"')
  // "...:\nbash\ncmd\n\nNext" lost its fence: a lone language word opens a block that ends at the blank line
  out = out.replace(/(^|\n)(bash|sh|shell|zsh|ts|typescript|js|javascript|json|python|py|diff|sql)\n([\s\S]*?)(?=\n\n|$)/g, (_m, pre, lang, body) => `${pre}\`\`\`${lang}\n${body}\n\`\`\``)
  return out
}