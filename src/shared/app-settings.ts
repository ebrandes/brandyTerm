import type { ThemeId } from './themes.ts'

export interface IdleCompactCfg {
  enabled: boolean
  /** idle minutes before compacting (inside the prompt cache window) */
  minutes: number
  /** context tokens below which there is nothing worth compacting */
  minTokens: number
}

/** What the app knows about the user: preferences (userData/settings.json, portable: see settings-file.ts)
 *  plus state and this machine's own things (userData/local-state.json). */
export interface AppSettings {
  /** interface theme; unset until this machine's window says which one it uses */
  theme?: ThemeId
  /** new threads (any project) start with "permitir tudo" on */
  allowAllThreads?: boolean
  /** project selected when the app closed */
  lastProjectId?: string
  /** projectId -> ISO time the user last had the project open (sidebar "novidades") */
  lastSeen?: Record<string, string>
  /** keep the machine awake while a thread or the coordinator works (default on) */
  keepAwake?: boolean
  /** native notifications of this machine (default on) */
  notifications?: boolean
  /** compact an idle coordinator's context (default on) */
  idleCompact?: IdleCompactCfg
  /** Claude runs get Code Mode (default on) */
  codeMode?: boolean
  /** Claude threads reply in the app's concise output style (default off) */
  conciseOutput?: boolean
  /** the thread manager links threads and unties their waits (default on) */
  threadManager?: boolean
  /** percentage of RAM kept free before another thread starts, 5 to 50 (default 15; never below 2 GB) */
  memoryReservePct?: number
  /** LAN host server for other BrandyTerm machines (default off) */
  remote?: { enabled: boolean; port: number }
  /** skills library repo, `dono/repo` or an https URL (default 'ebrandes/claude-kit') */
  skillsLibrary?: string
}

/** A change to the settings: idle compaction may come one value at a time. */
export type SettingsPatch = Omit<Partial<AppSettings>, 'idleCompact'> & { idleCompact?: Partial<IdleCompactCfg> }

export interface SettingsImportResult {
  ok: boolean
  /** file keys that were applied */
  applied: string[]
  /** keys this version does not know */
  ignored: string[]
  /** known keys whose value was refused */
  invalid: string[]
  /** absent with ok false: the user closed the dialog */
  error?: string
}
