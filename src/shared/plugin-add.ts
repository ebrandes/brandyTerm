// Installing plugins and skills from the app: what the review shows and what the calls answer.

export interface HookInfo {
  event: string
  command: string
}

export interface ServerInfo {
  name: string
  /** the command line, or the URL of a remote server */
  command: string
}

export type PackageRisk = 'alto' | 'medio' | 'baixo'

/** What a package contains, read from its files only (nothing in it runs). */
export interface PluginInventory {
  name: string
  version?: string
  description?: string
  hooks: HookInfo[]
  mcp: ServerInfo[]
  lsp: ServerInfo[]
  commands: string[]
  agents: string[]
  skills: string[]
  /** executable files and scripts, relative to the package */
  scripts: string[]
  /** markdown that runs a command when used (inline `!` commands or frontmatter hooks) */
  inline: string[]
  /** links pointing outside the package (never copied) */
  links: string[]
  warnings: string[]
  files: number
  risk: PackageRisk
}

export interface AddItem {
  key: string
  name: string
  kind: 'plugin' | 'skill'
  description?: string
}

/** The inventory of one item, with where exactly it came from. */
export interface AddReview {
  key: string
  origin: string
  commit?: string
  inventory: PluginInventory
}

export interface AddAnalysis {
  token: string
  origin: string
  items: AddItem[]
  /** already filled when there is a single item */
  review?: AddReview
}

export type AnalyzeReply = { ok: true; analysis: AddAnalysis } | { ok: false; erro: string }
export type InspectReply = { ok: true; review: AddReview } | { ok: false; erro: string }
export type AddReply = { ok: true; id: string; aviso?: string } | { ok: false; erro: string }
export type RemoveReply = { ok: true; aviso?: string } | { ok: false; erro: string }
export interface ScanReply {
  /** the scan finished and produced a report */
  ok: boolean
  /** serious findings, or no report: installing needs a second confirmation */
  blocked: boolean
  summary: string
}

/** The marketplace name every package installed by the app gets: `<name>@brandyterm`. */
export const ADDED_MARKET = 'brandyterm'
export const isAddedId = (id: string): boolean => id.split('#')[0].endsWith(`@${ADDED_MARKET}`)

export interface PluginAddApi {
  pickFolder(): Promise<string | null>
  /** downloads (or copies) into a throwaway folder and lists what can be installed */
  analyze(args: { origin: string }): Promise<AnalyzeReply>
  inspect(args: { token: string; key: string }): Promise<InspectReply>
  /** optional Claude Security pass over the reviewed item: costs tokens, can take 30 min */
  scan(args: { token: string; key: string }): Promise<ScanReply>
  /** `confirmed` is the checkbox; `force` installs over a blocked scan */
  install(args: { token: string; key: string; confirmed: boolean; force?: boolean; projectId?: string }): Promise<AddReply>
  cancel(token: string): Promise<void>
  remove(id: string): Promise<RemoveReply>
}
