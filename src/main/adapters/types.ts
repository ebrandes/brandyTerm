import type { ThreadRef } from '../../shared/connectors.ts'
import type { AgentId, AgentInfo, ApprovalDecision, Attachment, Effort, Todo } from '../../shared/types.ts'
import type { RunTag } from '../../shared/usage-report.ts'
import type { UsageRef } from '../../shared/usage.ts'

export interface ApprovalAsk {
  tool: string
  input: Record<string, unknown>
  /** one line: tool and its main argument */
  summary: string
  /** command, file or diff preview, truncated */
  detail?: string
  /** path outside the allowed folders that triggered the request, if any */
  blockedPath?: string
  /** a call to a connector tool (through the gateway): `id` is the connector id, `name` its label */
  connector?: { id: string; name: string; tool: string }
  signal: AbortSignal
}

export interface RunOpts {
  cwd: string
  prompt: string
  sessionId?: string
  model?: string
  effort?: Effort
  /** 'none' = pure text (coordinator); 'readonly' = may read the project, never write;
   * 'work' = thread that may run commands and edit, asking `approve` before anything not read-only;
   * 'scan' = claude-security scan in a throwaway folder (claude only) */
  tools: 'none' | 'readonly' | 'work' | 'scan'
  /** no tools at all: codex needs every tool feature switched off (claude 'none' already has none) */
  locked?: boolean
  /** with 'none' (the general chat): web search and reading web pages only, nothing on this computer */
  web?: boolean
  /** claude: keep one live process for this key across turns (the coordinator, per project) */
  keepAlive?: string
  /** 'work' runs: asks the user before a tool that is not pre-allowed; resolves with the decision */
  approve?: (r: ApprovalAsk) => Promise<ApprovalDecision>
  /** codex 'work' runs: the project's "permitir tudo" opens the network and clears the gateway tools */
  allowAll?: boolean
  /** JSON schema for the final answer (honoured by claude; codex relies on the prompt) */
  schema?: object
  /** plugin directories loaded in every run (claude --plugin-dir) */
  plugins?: string[]
  /** compact the session automatically when it reaches this many tokens */
  autocompact?: number
  /** the work thread this run belongs to: only runs carrying it load the connector gateway */
  thread?: ThreadRef
  /** files sent with this prompt (images/PDFs as content, text inlined, others by path) */
  attachments?: Attachment[]
  /** claude: instruction added to the system prompt, for prompts sent as typed (slash commands) */
  appendSystem?: string
  /** what the usage ledger records about this run */
  tag?: RunTag
  /** claude: the task list of the session being resumed (TaskUpdate refers to ids from earlier turns) */
  tasks?: Todo[]
  /** claude: how long (ms; 0 = not at all) an answer given with background tasks still running waits
   * for them, which keeps the run open. Missing: the run ends with its first answer */
  holdBackground?: (text: string) => number
}

export type AgentEvent =
  | { kind: 'session'; sessionId: string }
  /** a step of the run; with `id` it is a tool call that stays open until its tool-end */
  | { kind: 'activity'; text: string; id?: string; signature?: string }
  /** a file the run created or edited (absolute path) */
  | { kind: 'file'; path: string; op: 'write' | 'edit' }
  | { kind: 'text'; text: string }
  /** media files named by the agent ('text') or by a command or tool output ('tool'), as written */
  | { kind: 'media'; paths: string[]; from: 'text' | 'tool' }
  /** an image a tool returned (base64) */
  | { kind: 'image'; mime: string; data: string }
  /** the run is using a connector, skill or plugin; `liveOnly`: counted elsewhere (the connector hub) */
  | { kind: 'use'; use: UsageRef; id?: string; liveOnly?: boolean }
  /** `stable`: a step's position is its identity from one list to the next */
  | { kind: 'todos'; items: Todo[]; stable?: boolean }
  | { kind: 'usage'; input: number; output: number; cached: number; costUsd?: number; model?: string }
  /** context in use after the last model call, and the model's window */
  | { kind: 'context'; used: number; limit?: number }
  /** any other sign that the run is still alive (tool progress, thinking) */
  | { kind: 'alive' }
  /** a tool call is still running (heartbeat), or one that never becomes a step opened or ended (`done`) */
  | { kind: 'progress'; id: string; label?: string; elapsed?: number; done?: boolean }
  /** a tool call just ended; for claude also the point where it can read a message sent mid-turn */
  /** `result`: digest of what the call returned (never the content), when the adapter sees it */
  | { kind: 'tool-end'; id?: string; result?: string }
  | { kind: 'done'; ok: boolean; text: string; structured?: unknown; error?: string; limited?: boolean; account?: string; background?: string[] }

export interface RunHandle {
  done: Promise<void>
  cancel(): void
  /** the agent's process while it lives: the watcher looks at what its tree is doing */
  pid?(): number | undefined
  /** sends one more user message into the running turn; false when it cannot (missing: never can).
   * The returned function tells whether the agent read it. */
  push?(text: string, attachments: Attachment[]): false | (() => boolean)
  /** true while the run has answered and waits only for background tasks */
  held?(): boolean
  /** a message is waiting for a held run: stop waiting (a thread's handle first tries to push it in) */
  release?(): void
}

export interface AgentAdapter {
  id: AgentId
  detect(): Promise<AgentInfo>
  models: string[]
  run(opts: RunOpts, onEvent: (e: AgentEvent) => void): RunHandle
}
