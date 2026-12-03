/**
 * What the AGENTES panel can do for each agent. The command table is fixed: the screen shows it
 * and the main process runs it from here, so no command text ever travels between them.
 */
import { isNewer } from './semver.ts'

export type AgentActionKind = 'install' | 'update' | 'configure'

export interface AgentAction {
  kind: AgentActionKind
  label: string
  /** something is missing: the button stands out */
  primary: boolean
  /** update only: the installed version and the new one */
  hint?: string
}

/** what the machine that owns the CLIs tells the computers paired with it */
export interface AgentActionReport {
  /** the action running there, or the last one; null when there is none */
  status: ActionStatus | null
}

/** `expect`: the command the user confirmed; the machine that runs refuses another one */
export interface AgentActionRequest {
  agent: string
  kind: AgentActionKind
  expect?: string
}

export interface AgentCommand {
  program: string
  args: string[]
  /** exactly what runs, as the user reads it before confirming */
  display: string
  /** false: the user runs it in a terminal */
  runnable: boolean
  note: string
}

export interface ActionStatus {
  agent: string
  kind: AgentActionKind
  state: 'running' | 'done' | 'error'
  /** last lines of the command's output */
  lines: string[]
  error?: string
  /** set in the report to paired machines: tells one run from the next */
  run?: number
}

export interface AgentActionsApi {
  run(agent: string, kind: AgentActionKind, expect?: string): Promise<{ ok: boolean; error?: string }>
  cancel(): Promise<void>
  /** detects the agents again */
  recheck(): Promise<void>
  onStatus(cb: (s: ActionStatus) => void): () => void
}

const LABELS: Record<AgentActionKind, string> = { install: 'Instalar', update: 'Atualizar', configure: 'Configurar' }

/** the x.y.z[-pre] inside what a CLI prints, such as "codex-cli 0.172.0" */
const versionIn = (text = ''): string | undefined => /\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/.exec(text)?.[0]

/** null: nothing to offer. Atualizar needs a published version newer than the installed one. */
export function agentAction(a: {
  installed: boolean
  found?: boolean
  loggedIn?: boolean
  outdated?: boolean
  version?: string
  latest?: string
}): AgentAction | null {
  const primary = !a.installed || !!a.outdated
  const offer = (kind: AgentActionKind): AgentAction => ({ kind, label: LABELS[kind], primary })
  if (!a.installed && !a.found) return offer('install')
  if (!a.installed && a.loggedIn === false) return offer('configure')
  const current = versionIn(a.version)
  if (!current || !a.latest || !isNewer(a.latest, current)) return null
  return { ...offer('update'), hint: `Versão atual ${current} → nova ${a.latest}` }
}

const plain = (program: string, args: string[], note: string, runnable = true): AgentCommand => ({
  program,
  args,
  display: [program, ...args].join(' '),
  runnable,
  note
})

/** an install script of the vendor, run by the system shell */
const script = (program: string, flags: string[], text: string, note: string): AgentCommand => ({
  program,
  args: [...flags, text],
  display: text,
  runnable: true,
  note
})

const NPM = 'Precisa do Node.js e do npm. Instala o pacote oficial para o seu usuário.'
const NPM_CLAUDE = 'Precisa do Node.js 22 ou mais novo e do npm. Instala o pacote oficial para o seu usuário.'
const SELF = 'Usa o atualizador do próprio CLI. Threads abertas seguem na versão antiga.'
const AGY = 'Baixa e executa o script oficial do Google, que também pode alterar o perfil do seu shell.'

type Table = Partial<Record<AgentActionKind, (win: boolean) => AgentCommand>>

/**
 * Sources, checked on 2026-12-03 (each `update` also against the CLI's own `--help`):
 * - Claude Code: https://code.claude.com/docs/en/setup (npm install, `claude update`)
 * - Codex CLI: https://github.com/openai/codex#readme (npm install), `codex update --help`
 * - Antigravity CLI: https://antigravity.google/docs/getting-started?tab=cli (install scripts), `agy --help`
 */
const COMMANDS: Record<string, Table> = {
  claude: {
    install: () => plain('npm', ['install', '-g', '@anthropic-ai/claude-code@latest'], NPM_CLAUDE),
    update: () => plain('claude', ['update'], SELF)
  },
  codex: {
    install: () => plain('npm', ['install', '-g', '@openai/codex'], NPM),
    update: () => plain('codex', ['update'], SELF)
  },
  antigravity: {
    install: (win) =>
      win
        ? script('powershell', ['-NoProfile', '-Command'], 'irm https://antigravity.google/cli/install.ps1 | iex', AGY)
        : script('bash', ['-c'], 'set -o pipefail; curl -fsSL https://antigravity.google/cli/install.sh | bash', AGY),
    update: () => plain('agy', ['update'], SELF),
    configure: () => plain('agy', [], 'Rode no seu terminal e faça o login. Depois, volte aqui e verifique de novo.', false)
  }
}

export function agentCommand(agent: string, kind: AgentActionKind, platform: string): AgentCommand | null {
  if (!Object.hasOwn(COMMANDS, agent) || !Object.hasOwn(COMMANDS[agent], kind)) return null
  return COMMANDS[agent][kind]!(platform === 'win32')
}
