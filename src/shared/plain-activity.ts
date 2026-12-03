// The steps of a run are raw tool labels (adapters/*-events.ts). Where a person follows a thread
// from outside, they are said in words: no command, path or tool name. Plain text rules.

export type Tense = 'past' | 'now'
type Verb = [past: string, now: string]

const SENTENCE = /^(?:Aguardando|Preparando|Planejando|Iniciando|Limite da conta)/
const SCRIPT = /^(?:REPL|Agente(?: \S+)?)(?:: (.*))?$/s
const HIDDEN = /^(?:TaskCreate|TaskUpdate|TaskList|TodoWrite|ToolSearch|Skill)\b/
const RAW = /[/;|>]|__/

const SEARCHED: Verb = ['procurou no código', 'procurando no código']
const WEB: Verb = ['pesquisou na web', 'pesquisando na web']

/** the first kind found among the commands of a line names the whole line */
const SHELL: [RegExp, Verb][] = [
  [/^(?:(?:npm|pnpm|yarn)(?: run)? test|node\b.*\s--test|(?:pytest|vitest|jest|cargo test|go test))\b/, ['rodou os testes', 'rodando os testes']],
  [/^(?:tsc\b|(?:npm|pnpm|yarn)(?: run)? typecheck)/, ['verificou os tipos', 'verificando os tipos']],
  [/^(?:(?:npm|pnpm|yarn)(?: run)? build|electron-vite build|cargo build|go build)\b/, ['gerou o build', 'gerando o build']],
  [/^git\b.*?\s(?:apply|commit|worktree)\b/, ['preparou as alterações', 'preparando as alterações']],
  [/^git\b.*?\s(?:diff|status|log|show)\b/, ['conferiu as alterações', 'conferindo as alterações']],
  [/^(?:rg|grep|find|ls|cat)\b/, SEARCHED]
]

function shell(line: string): Verb {
  const commands = line.split(/\n|;|&&|\|\|?/).map((c) => c.trim().replace(/^(?:\w+=\S+\s+|rtk\s+|npx\s+)+/, ''))
  const found = SHELL.find(([kind]) => commands.some((c) => kind.test(c)))
  return found?.[1] ?? ['rodou comandos no terminal', 'rodando comandos no terminal']
}

const baseName = (path: string): string => path.trim().split(/[\\/]/).pop() || 'um arquivo'

function connector(server: string, tool: string): Verb {
  if (server === 'brandy' && tool.startsWith('queue_apply')) return ['pediu para aplicar as alterações', 'pedindo para aplicar as alterações']
  return [`usou o conector ${server}`, `usando o conector ${server}`]
}

function verbOf(label: string): Verb | undefined {
  const mcp = /^mcp__(.+?)__(\S+)/.exec(label) ?? /^MCP (\S+) · (\S+)/.exec(label)
  if (mcp) return connector(mcp[1], mcp[2])
  if (label.startsWith('Navegador:')) return ['usou o navegador', 'usando o navegador']
  const [, head, rest = ''] = /^(\S+)(?:\s+(.*))?$/s.exec(label) ?? []
  switch (head) {
    case 'Bash': case '$': case 'run_command': return shell(rest)
    case 'Read': case 'view_file': return [`leu ${baseName(rest)}`, `lendo ${baseName(rest)}`]
    case 'Edit': case 'Write': case 'MultiEdit': case 'NotebookEdit': case 'write_to_file': case 'replace_file_content':
      return [`editou ${baseName(rest)}`, `editando ${baseName(rest)}`]
    case 'Grep': case 'Glob': case 'grep_search': case 'list_dir': return SEARCHED
    case 'WebSearch': case 'WebFetch': case 'web_search': case 'search_web': return WEB
    case 'file_change': return ['editou arquivos', 'editando arquivos']
    case 'mcp_tool_call': return ['usou um conector', 'usando um conector']
  }
  return undefined
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)
/** mid sentence; an acronym keeps its capitals */
const lower = (text: string): string => (/^\p{Lu}\p{Ll}/u.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text)

/** one step in words; a sentence stays as it is; undefined when there is nothing a person would read */
export function plainStep(step: string, tense: Tense): string | undefined {
  const label = step.replace(/^↳ (?:[^·]*· )?/, '').trim()
  if (!label || HIDDEN.test(label)) return undefined
  if (SENTENCE.test(label)) return label
  const script = SCRIPT.exec(label)
  if (script) return script[1]?.trim() || undefined
  const verb = verbOf(label)
  if (verb) return tense === 'past' ? verb[0] : capital(verb[1])
  return RAW.test(label) ? undefined : label
}

/** what a thread did last, in one sentence */
export function plainActivity(steps: string[]): string | undefined {
  const said = steps.slice(-6).flatMap((s) => plainStep(s, 'past') ?? [])
  const last = said.filter((s, i) => s !== said[i - 1]).slice(-2)
  return last.length ? `Por último, ${last.map((s) => lower(s.replace(/[.…]+$/, ''))).join(' e ')}.` : undefined
}

/** the line of what a thread is doing right now */
export const liveLine = (step: string): string => plainStep(step, 'now') ?? 'Trabalhando…'

/** the note of a thread: while it runs it may be the raw label of its last step */
export function liveNote(t: { state: string; note?: string; steps?: string[] }): string | undefined {
  return t.state === 'running' && t.note && t.steps?.includes(t.note) ? liveLine(t.note) : t.note
}
