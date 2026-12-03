// The general chat: a conversation outside any project. It answers, forwards to a project's
// coordinator, or proposes opening, cloning or creating one, which only happens after the user confirms.
import type { AgentId, Message, Usage } from './types.ts'

/** what a button of a proposal does; the values stay in the main process, the screen sends the index */
export type GeneralOption =
  | { kind: 'forward'; name: string; projectId: string }
  | { kind: 'open'; name: string; path: string }
  /** `fullName` and what follows come from GitHub, when the app found the repository by name */
  | { kind: 'clone'; name: string; repo: string; dest: string; fullName?: string; description?: string; private?: boolean }
  /** a new project; `exists`: the folder is already there, and empty */
  | { kind: 'create'; name: string; path: string; exists: boolean }

export interface GeneralProposal {
  id: string
  options: GeneralOption[]
  /** the user's own words, sent to the coordinator once confirmed */
  request: string
  state: 'pending' | 'running' | 'done' | 'cancelled' | 'failed'
}

export interface GeneralMessage extends Message {
  /** who answered */
  agent?: AgentId
  /** `created`: nothing was forwarded, the project was made and registered */
  /** `cloned`, `opened`: the same, after cloning or only showing the project */
  route?: { projectId: string; projectName: string; created?: boolean; action?: 'cloned' | 'opened' }
  proposal?: GeneralProposal
}

export interface GeneralChatState {
  agent: AgentId
  messages: GeneralMessage[]
  /** one CLI session per agent; `seen` is the last message it already knows, `v` the version of
   *  the instructions it learned */
  sessions: Partial<Record<AgentId, { id: string; seen: string; v?: number }>>
  usage: Usage
  busy: boolean
  /** messages sent and not answered yet, the one running included */
  waiting: number
  /** a request waiting for the user to give a folder or a repository address */
  asked?: string
  /** how many old messages are in the archive file */
  archived?: number
}

export interface GeneralChatApi {
  send(text: string): Promise<void>
  setAgent(agent: AgentId): Promise<void>
  confirm(proposalId: string, option: number): Promise<void>
  cancel(proposalId: string): Promise<void>
  stop(): Promise<void>
  archived(): Promise<GeneralMessage[]>
}
