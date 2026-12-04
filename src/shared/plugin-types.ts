import type { AgentCoverage } from './plugin-health.ts'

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
