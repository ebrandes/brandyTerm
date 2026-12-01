import type { Thread } from '../shared/types.ts'
import type { MemoryNote } from './memory.ts'

export type ReportKind = 'curto' | 'completo'

export interface Report {
  feito?: string
  decidido?: string
  arquivos?: string
  pendente?: string
  verificado?: string
  precisa?: string
  proximo?: string
  /** the whole answer, trimmed and uncut */
  texto: string
}

const EMPTY_RE = /^(nada|nenhum|nenhuma|-)[.!;,]*$/i
// scoped to this answer: a killed silent turn may leave it in the session before the user's next message
const NO_CHANGES = 'Não altere arquivos nem rode comandos nesta resposta.'
// the visible fields, in reading order: label shown, and the labels read (saved reports use the older ones)
const FIELDS = [
  ['feito', 'O que mudou', 'O QUE MUDOU|FEITO'],
  ['arquivos', 'Onde', 'ONDE|ARQUIVOS'],
  ['verificado', 'Verificado', 'VERIFICADO'],
  ['pendente', 'Falta', 'FALTA|PENDENTE'],
  ['precisa', 'Precisa de você', 'PRECISA DE VOC[ÊE]'],
  ['proximo', 'Próximo passo', 'PR[ÓO]XIMO PASSO'],
  ['decidido', 'Decidido', 'DECIDIDO']
] as const
const FIELD_OF = FIELDS.map(([key, , names]) => [key, new RegExp(`^(?:${names})$`, 'i')] as const)
// RESUMO and the question lines (the thread's own closing lines) end the current label and are not kept
const LABEL_RE = new RegExp(
  `^\\s*(?:[-*]\\s+)?\\**\\s*(${FIELDS.map((f) => f[2]).join('|')}|RESUMO|CONTEXTO|PERGUNTA|MOTIVO|OPCOES|EFEITOS)\\**\\s*:\\**`,
  'i'
)
/** raw text shown when no label was parsed */
const RAW_MAX: Record<ReportKind, number> = { curto: 600, completo: 2000 }
const SHORT_MAX = 200

const REPORT_LINES =
  'em linguagem clara, sem jargão interno, IDs nem processo, só as linhas com conteúdo:\n' +
  'O QUE MUDOU: … (efeito para quem usa)\n' +
  'ONDE: … (arquivos principais)\n' +
  'VERIFICADO: … (ou "não verificado")\n' +
  'FALTA: …\n' +
  'PRECISA DE VOCÊ: … (aprovar, testar, decidir)\n' +
  'PRÓXIMO PASSO: …\n' +
  'DECIDIDO: … (vale daqui em diante)\n' +
  NO_CHANGES

export function reportPrompt(kind: ReportKind): string {
  const scope = kind === 'curto' ? 'em poucas linhas' : 'cobrindo a conversa inteira, em até 15 linhas'
  return `Resuma esta thread ${scope} para quem só vai ler o coordenador, ${REPORT_LINES}`
}

export function askPrompt(question: string): string {
  return (
    `O coordenador do projeto pergunta: ${question}\n` +
    `Responda em até 10 linhas, com o que você sabe desta thread. ${NO_CHANGES}`
  )
}

/** Sends a poor question back to its thread: only the question is rewritten, nothing else is done. */
export function completeAskPrompt(question: NonNullable<Thread['question']>, missing: string[]): string {
  const { more = [], ...first } = question
  const asked = [first, ...more].map((q) => {
    const options = q.options?.map((o, i) => (i === 0 && q.recommended ? '*' : '') + o).join(' | ')
    return `PERGUNTA: ${q.text}` + (options ? `\nOPCOES: ${options}` : '')
  })
  return (
    `Antes de mostrar sua pergunta ao usuário: ela está incompleta. Falta ${missing.join(', ')}.\n` +
    'Reescreva só a pergunta para quem não acompanhou o seu trabalho, em linguagem concreta e sem jargão interno, ' +
    'mantendo as mesmas decisões, neste formato:\n' +
    'CONTEXTO: <o que você estava fazendo e para quê>\n' +
    'PERGUNTA: <pergunta curta>\n' +
    'MOTIVO: <por que precisa dessa decisão agora>\n' +
    'OPCOES: *a | b | c\n' +
    'EFEITOS: <o que acontece com a> | <o que acontece com b> | <o que acontece com c>\n' +
    'CONTEXTO vem uma vez só; PERGUNTA, MOTIVO, OPCOES e EFEITOS se repetem em cada decisão. Sem alternativas, omita OPCOES e EFEITOS.\n' +
    `Sua pergunta como está:\n${asked.join('\n')}\n` +
    NO_CHANGES
  )
}

export function followUpPrompt(title: string, question: string, answer: string): string {
  return (
    `A thread “${title}” respondeu à sua pergunta.\n` +
    `Pergunta: ${question}\n` +
    `Resposta: ${answer}\n` +
    'Escreva em "reply" a resposta para o usuário, com tasks=[]. Responda somente com o JSON.'
  )
}

function clean(value: string): string | undefined {
  const v = value.replace(/\s+/g, ' ').trim()
  return !v || EMPTY_RE.test(v) ? undefined : v
}

export function parseReport(text: string): Report {
  const trimmed = text.trim()
  const values: Record<string, string> = {}
  let current: string | null = null
  for (const line of trimmed.split('\n')) {
    const m = LABEL_RE.exec(line)
    if (m) {
      current = FIELD_OF.find(([, names]) => names.test(m[1]))?.[0] ?? null
      if (current) values[current] = line.slice(m[0].length)
    } else if (current) {
      values[current] += ' ' + line
    }
  }
  const field = (key: string) => clean(values[key] ?? '')
  return {
    feito: field('feito'),
    decidido: field('decidido'),
    arquivos: field('arquivos'),
    pendente: field('pendente'),
    verificado: field('verificado'),
    precisa: field('precisa'),
    proximo: field('proximo'),
    texto: trimmed
  }
}

function cap(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) + '…' : text
}

/** The visible report (markdown): one item per field, or the raw answer when it had no labels. */
export function reportBody(r: Report, kind: ReportKind): string {
  const items = FIELDS.filter(([key]) => r[key]).map(([key, label]) => `- **${label}:** ${r[key]}`)
  return items.length ? items.join('\n') : cap(r.texto, RAW_MAX[kind])
}

/** Where a report says what is still open: its decision fields, or the whole text without labels. */
export function summaryDecisions(r: Report): string {
  const open = [r.decidido, r.pendente, r.precisa].filter(Boolean)
  return open.length ? open.join('\n') : r.texto
}

/** The short line of the summary card that links to the thread. */
export function reportShort(r: Report): string {
  return r.feito ?? cap(r.texto, SHORT_MAX)
}

export function reportNotes(title: string, r: Report, kind: ReportKind): MemoryNote[] {
  const notes: MemoryNote[] = []
  const add = (section: MemoryNote['section'], value?: string): void => {
    if (value) notes.push({ section, text: `“${title}”: ${value}` })
  }
  add('Recente', r.feito)
  add('Decisões', r.decidido)
  if (kind === 'completo') add('Pendências', r.pendente)
  return notes
}