import type { AskClosed, AskQuestion, AskRef } from './ask-types.ts'
import type { GeneralChatState } from './general-chat.ts'
import type { ApplyQueueView } from './apply-queue.ts'
import type { MachineInfo, MachineOs } from './remote/machine.ts'
import type { ConnectorsState, ThreadLogin } from './connectors.ts'
import type { ProjectSkillsView } from './skills.ts'
import type { AgentCoverage } from './plugin-health.ts'
import type { QueuedMessage } from './queued-message.ts'
import type { ThreadWatch } from './thread-watch.ts'
import type { ThreadLife } from './thread-life.ts'
import type { RunTool } from './run-activity.ts'
import type { AccountsState } from './account-types.ts'
import type { AppSettings } from './app-settings.ts'
import type { UsageCount, UsageRef } from './usage.ts'
import type { MessageModel } from './model-prefix.ts'
import type { AgentActionReport } from './agent-actions.ts'

export type { CatalogItem, ProjectSkillsView, SkillRow, SkillsList } from './skills.ts'
export type { AccountsState, ClaudeAccount, LimitWindow } from './account-types.ts'
export type { AppSettings, IdleCompactCfg, SettingsImportResult, SettingsPatch } from './app-settings.ts'
export type AgentId = 'claude' | 'codex' | 'antigravity'
export type ThreadState = 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'interrupted' | 'cancelled'
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
/** /rota's level for a task: what model does it, and whether it is planned first */
export type Tier = 'leve' | 'padrao' | 'pesado'

export const AGENT_NAMES: Record<AgentId, string> = {
  claude: 'Claude',
  codex: 'Codex',
  antigravity: 'Antigravity'
}

export const EFFORT_LABEL: Record<Effort, string> = {
  low: 'Esforço baixo',
  medium: 'Esforço médio',
  high: 'Esforço alto',
  xhigh: 'Esforço extra alto',
  max: 'Esforço máximo'
}

export interface Usage {
  input: number
  output: number
  cached: number
  costUsd?: number
  /** measured = reported by the CLI; unknown = CLI gave nothing */
  measured: boolean
}

export interface Summary {
  agent: AgentId
  title: string
  text: string
  threadId?: string
  /** what is still open, and what the user has to do; absent in older messages */
  pending?: string
  needsYou?: string
}

/** A file the user pasted, dropped or picked; stored under the app's data folder. */
export interface Attachment {
  id: string
  name: string
  /** image and pdf go to the model as content blocks; text is inlined; file is referenced by path */
  kind: 'image' | 'pdf' | 'text' | 'file'
  mime: string
  size: number
  path: string
  /** the user drew marks on the image before sending */
  marked?: boolean
}

/** Something the composer offers after "/": an app command, a plugin skill/command or a project command. */
export interface SlashCommand {
  name: string
  description: string
  source: 'app' | 'plugin' | 'project'
  /** a skill (model-invoked through the Skill tool), not just a user command */
  skill?: boolean
}

/** A file or folder offered after "@" in the composer. */
export interface FsEntry {
  /** the text inserted after "@": relative to the project root, or as typed for "~/" and "/" paths; folders end with '/' */
  path: string
  kind: 'file' | 'dir'
}

export interface Message {
  id: string
  author: 'user' | 'coordinator' | 'agent' | 'system'
  time: string
  text: string
  summaries?: Summary[]
  isError?: boolean
  /** the plan a thread's planning phase handed to its execution */
  plan?: boolean
  attachments?: Attachment[]
  /** threads the coordinator opened with this message (shown as clickable chips) */
  threads?: string[]
  /** a thread is asking the user something; answer routes back to that thread */
  ask?: AskRef
  /** the model and effort the user chose with a `!model-effort` prefix */
  model?: MessageModel
}

export interface Todo {
  text: string
  status: 'pending' | 'in_progress' | 'completed'
  /** times the step left "completed" to be worked on again */
  again?: number
  /** the step in progress when the work came back to this one */
  from?: string
  /** the reason the agent gave for coming back */
  why?: string
  /** the step's own wording, when `text` shows another one while it is in progress */
  key?: string
}

export type ApprovalDecision = 'allow' | 'deny' | 'always' | 'all' | 'forever'

export interface ContextUse {
  used: number
  limit: number
}

/** A tool call the thread wants to make and the user must approve (Bash that changes things, edits, web). */
export interface ToolApproval {
  id: string
  tool: string
  summary: string
  /** command, file and diff preview, truncated */
  detail?: string
  /** label of the "always" button: what it will allow from now on */
  always?: string
  /** a connector call: the card shows the connector's name; the thread's "permitir tudo" does not cover it, the project's does */
  connector?: { name: string; tool: string }
  createdAt: string
}

/** a file a thread created or edited; `path` is relative to the project root */
export interface ThreadFile {
  path: string
  op: 'write' | 'edit'
  at: string
  step?: string
}

export type { ArtifactContent, ArtifactKind, MediaKind } from './artifact-types.ts'

/** The planning phase of a `pesado` thread: another model reads the code first, read-only. */
export interface ThreadPlan {
  model: string
  effort: Effort
  sessionId?: string
  text?: string
  usage?: Usage
  /** the phase is over (plan written, answered without changes, or skipped after a failure) */
  done?: boolean
}

export interface Thread {
  /** MCP connectors, skills and plugins in use by the current run */
  using?: UsageRef[]
  /** what this thread has used so far, with how many times */
  used?: UsageCount[]
  queued?: QueuedMessage[]
  /** messages sent to other threads, by the id of the other (see thread-peer.ts) */
  peers?: Record<string, { title: string; sent: number; extra?: boolean }>
  /** starts only after this thread leaves running/queued/waiting */
  after?: { id: string; title: string }
  tier?: Tier
  /** `pesado+`: a `pesado` thread that failed was replaced by this one */
  boost?: boolean
  plan?: ThreadPlan
  id: string
  requestId: string
  title: string
  objective: string
  agent: AgentId
  model?: string
  effort: Effort
  state: ThreadState
  note?: string
  /** set while state === 'waiting': the thread needs a decision from the user */
  question?: AskQuestion & { more?: AskQuestion[] }
  /** why the coordinator picked this agent/model/effort */
  why?: string
  /** skill the coordinator told the thread to load first */
  skill?: string
  /** a /skill-* thread: only these get the skills_* gateway tools */
  skillsTask?: 'init' | 'refresh' | 'install'
  /** execution plan of the current run (TodoWrite / plan tool) */
  todos: Todo[]
  /** short log of actions of the current run (only the last ones) */
  steps: string[]
  /** how many actions the run has had, the dropped ones included */
  stepCount?: number
  /** the watcher's warning while the run looks stuck */
  watch?: ThreadWatch
  /** start of the current run: media changed after it becomes artifact cards */
  runAt?: string
  /** files the thread created or edited, newest last (artifact cards) */
  files?: ThreadFile[]
  cited?: import('./artifact-types.ts').CitedMedia[]
  summary?: string
  /** what the thread says is still open (its PENDENTE: line); a done thread without it is resolved */
  pending?: string
  /** auto-resolved: done with nothing pending, folded away in the overview */
  resolved?: boolean
  /** set while the run waits for the user to allow a tool call */
  approval?: ToolApproval
  /** what the user allowed for good in this thread ("always"): tool families and command heads */
  allow?: string[]
  /** the user allowed every tool call in this thread */
  allowAll?: boolean
  /** connector logins this thread waits on */
  logins?: ThreadLogin[]
  /** last sign of life of the current run (any agent message); a long silence shows as "parada" */
  aliveAt?: string
  /** the tool call open right now; cleared when it ends and with the run */
  tool?: RunTool
  /** last thing the run actually did (tool start or end, plan, text), unlike a bare heartbeat */
  activityAt?: string
  /** signs of life of the run's processes, while the watcher has a reason to look */
  life?: ThreadLife
  /** claude: the session's task list, so a resumed turn can update tasks created before it */
  tasks?: Todo[]
  /** context window of the last call: tokens in use and the model's limit */
  context?: ContextUse
  /** a report is being written in the thread's session ("Escrevendo resumo…") */
  reporting?: boolean
  askClosed?: AskClosed
  /** when the thread's summary last reached the coordinator (by click or automatically) */
  reportedAt?: string
  /** why the last report failed; cleared by a retry or a new turn */
  reportError?: string
  sessionId?: string
  /** left by a session that ran out of context: what the next one starts from */
  handoff?: string
  /** files of the request that opened the thread, sent with its first run */
  attachments?: Attachment[]
  messages: Message[]
  usage: Usage
  createdAt: string
  updatedAt: string
  /** brought back from the archive: counts as recent activity for the retention rule */
  restoredAt?: string
  /** set aside: superseded by another thread (by/byTitle) or discarded; not pending, not red */
  retired?: { reason: 'superseded' | 'discarded'; by?: string; byTitle?: string; at: string }
}

export interface ProcessInfo {
  id: string
  name: string
  command: string
  state: 'running' | 'exited'
  exitCode?: number | null
  /** ports seen in the process output (localhost:PORT) */
  ports: number[]
  log: string[]
  startedAt: string
}

export interface Project {
  /** messages to the coordinator still waiting to be delivered */
  queued?: QueuedMessage[]
  /** the last knot of waiting threads the thread manager handled: a restart does not handle it again */
  managerKnot?: string
  id: string
  name: string
  path: string | null
  demo: boolean
  messages: Message[]
  threads: Thread[]
  /** turns: calls in the current session, which restarts every few dozen (the project memory carries over) */
  coordinator: { agent?: AgentId; sessionId?: string; usage: Usage; turns?: number; context?: ContextUse; compactedAt?: string }
  /** coordinator call in flight */
  busy: boolean
  synthesized: string[]
  /** dev servers and other long-running commands started by the user */
  processes: ProcessInfo[]
  /** threads moved to the archive file (kept out of the state and the IPC); recomputed at startup */
  archived?: { count: number; usage: Usage }
  /** never shown to remote devices */
  remoteHidden?: boolean
  /** "permitir tudo", on unless the user turned it off (false): its threads ask nothing, connectors included, and codex reaches the internet. Per machine, never in settings.json */
  allowAll?: boolean
  /** the user archived the project: listed under "Arquivados" at the end of the sidebar (the folder is untouched) */
  archivedAt?: string
  /** the machine that owns it (`agents`: another one's), set only in the renderer's merged state */
  machine?: { id: string; name: string; os: MachineOs; remote: boolean; online: boolean; since?: string; agents?: AgentInfo[]; agentAction?: AgentActionReport }
}

/** One archived thread, as listed on demand by the board (no messages). */
export interface ArchivedThreadInfo {
  projectId: string
  projectName: string
  id: string
  title: string
  agent: AgentId
  state: ThreadState
  summary?: string
  note?: string
  createdAt: string
  updatedAt: string
}

export interface AgentInfo {
  id: AgentId
  name: string
  installed: boolean
  /** the CLI is on the PATH but this app cannot run it yet (`installed` stays false) */
  found?: boolean
  /** false: found, but its CLI has no active login */
  loggedIn?: boolean
  /** older than the version this app needs */
  outdated?: boolean
  version?: string
  /** newest version published by the vendor; absent when the last check failed */
  latest?: string
  note: string
  picks?: { family: string; id?: string; efforts: Effort[] }[]
}

/** A plugin from the user's own Claude Code install that threads may load. */
export interface UserPlugin {
  id: string
  name: string
  version?: string
  /** `project`: installed for one project only, loaded only in that project's threads */
  scope: 'user' | 'project'
  /** folder name of that project */
  project?: string
  description?: string
  skills: number
  commands: number
  agents: number
  /** hooks run on every thread (they can change the output style) */
  hooks: boolean
  /** ships an MCP server; threads never load it (--strict-mcp-config) */
  mcp: boolean
  on: boolean
  /** installed by the app's "+" (so it can be removed), and where it came from */
  added?: boolean
  source?: string
}

export interface UserPluginsState {
  /** the user's ~/.claude/skills (and commands), as the plugin "pessoal" */
  personal?: { skills: number; commands: number; on: boolean }
  list: UserPlugin[]
}

export interface PluginInfo {
  id: string
  name: string
  /** `plugin` adds skills/agents/commands; `mcp` ships an MCP server; `tool` is a CLI hooked into runs (RTK) */
  kind: 'plugin' | 'mcp' | 'tool'
  /** plugin dir, or the binary path for a `tool`; undefined when not installed */
  dir?: string
  version?: string
  /** optional plugins are installed by the user from the sidebar */
  optional?: boolean
  /** true while `claude plugin install` runs */
  installing?: boolean
  /** last install error, shown in the sidebar */
  error?: string
  /** loaded only by the security scan, never in threads (claude-security) */
  scanner?: boolean
  /** claude-security result of the last install attempt; `blocked` waits for the user */
  review?: { summary: string; report?: string; blocked: boolean }
  note: string
  /** token-saving tools only: does it act on each installed agent? */
  coverage?: AgentCoverage[]
}

export interface AppState {
  projects: Project[]
  agents: AgentInfo[]
  plugins: PluginInfo[]
  accounts?: AccountsState
  userPlugins?: UserPluginsState
  /** projectId -> its skills panel (local projects with a folder) */
  projectSkills?: Record<string, ProjectSkillsView>
  settings?: AppSettings
  machine?: MachineInfo
  connectors?: ConnectorsState
  applyQueue?: ApplyQueueView
  general?: GeneralChatState
  /** this machine's install or update, for paired machines; its presence says they may ask for one */
  agentAction?: AgentActionReport
}

export const MAX_ACTIVE_THREADS = 4

/** files per message */
export const MAX_FILES = 12
export { projectTokens } from './project-tokens.ts'
