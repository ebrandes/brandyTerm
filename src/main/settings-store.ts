// The settings on disk, in two files: settings.json holds the preferences people may edit and take to
// another computer (shared/settings-file.ts); local-state.json holds state and this machine's own
// things. No Electron: the paths come from outside.
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { AppSettings, Project, SettingsPatch } from '../shared/types.ts'
import { DEFAULT_IDLE_COMPACT } from '../shared/idle.ts'
import { clampReservePct } from '../shared/memory-admit.ts'
import { themeOf } from '../shared/themes.ts'
import { fromFile, isObject, parseSettingsText, settingsText } from '../shared/settings-file.ts'
import { mergeLastSeen, seedLastSeen } from './last-seen.ts'
import { mergeRemote } from './remote/remote-settings.ts'
import { loadWindowTheme } from './window-theme.ts'

export interface SettingsPaths {
  settingsFile: string
  localFile: string
  themeFile: string
}

const LOCAL = ['lastProjectId', 'lastSeen', 'remote', 'skillsLibrary'] as const
type LocalState = Pick<AppSettings, (typeof LOCAL)[number]>

const readText = (file: string): string | undefined => {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
}

const parseObject = (text: string): Record<string, unknown> | undefined => {
  try {
    const value: unknown = JSON.parse(text.replace(/^\uFEFF/, ''))
    return isObject(value) ? value : undefined
  } catch {
    return undefined
  }
}

/** whole or not at all: a crash mid-write must not leave half a file */
const writeWhole = (file: string, text: string): void => {
  writeFileSync(`${file}.tmp`, text)
  renameSync(`${file}.tmp`, file)
}

const localText = (s: AppSettings): string => JSON.stringify(Object.fromEntries(LOCAL.map((k) => [k, s[k]])), null, 2)

function applyPatch(current: AppSettings, patch: SettingsPatch): AppSettings {
  const next: AppSettings = { ...current }
  if ('theme' in patch && themeOf(patch.theme).id === patch.theme) next.theme = patch.theme
  if ('allowAllThreads' in patch) next.allowAllThreads = !!patch.allowAllThreads || undefined
  if ('lastProjectId' in patch) next.lastProjectId = typeof patch.lastProjectId === 'string' ? patch.lastProjectId : undefined
  if ('lastSeen' in patch) next.lastSeen = mergeLastSeen(current.lastSeen, patch.lastSeen)
  if ('keepAwake' in patch) next.keepAwake = patch.keepAwake !== false
  if ('notifications' in patch) next.notifications = patch.notifications !== false
  if ('codeMode' in patch) next.codeMode = patch.codeMode !== false
  if ('conciseOutput' in patch) next.conciseOutput = patch.conciseOutput === true
  if ('threadManager' in patch) next.threadManager = patch.threadManager !== false
  if ('memoryReservePct' in patch) next.memoryReservePct = clampReservePct(patch.memoryReservePct)
  if ('remote' in patch && patch.remote) next.remote = mergeRemote(current.remote, patch.remote)
  if ('idleCompact' in patch && patch.idleCompact) next.idleCompact = { ...DEFAULT_IDLE_COMPACT, ...current.idleCompact, ...patch.idleCompact }
  return next
}

/** The old single file, as flat preferences plus the state that now lives elsewhere. */
function splitOld(obj: Record<string, unknown>): { prefs: Record<string, unknown>; local: Record<string, unknown>; old: boolean } {
  const prefs = { ...obj }
  const local: Record<string, unknown> = {}
  let old = false
  for (const key of LOCAL) {
    if (!(key in prefs)) continue
    local[key] = prefs[key]
    delete prefs[key]
    old = true
  }
  if (isObject(prefs.idleCompact)) {
    const { enabled, minutes, minTokens } = prefs.idleCompact
    delete prefs.idleCompact
    Object.assign(prefs, JSON.parse(JSON.stringify({ idleCompact: enabled, idleCompactMinutes: minutes, idleCompactMinTokens: minTokens })))
    old = true
  }
  return { prefs, local, old }
}

export function createSettingsStore(paths: SettingsPaths) {
  let settings: AppSettings = {}
  /** the preferences file as this process last read or wrote it */
  let seen: string | undefined
  /** the file on disk cannot be read as settings: keep a copy before writing over it */
  let broken = false

  const backup = (): void => {
    try {
      copyFileSync(paths.settingsFile, `${paths.settingsFile}.bak`)
    } catch (e) {
      console.error('[settings]', e)
    }
  }
  const saveLocal = (): void => writeWhole(paths.localFile, localText(settings))
  const savePrefs = (): void => {
    if (broken) backup()
    const text = settingsText(settings)
    writeWhole(paths.settingsFile, text)
    seen = text
    broken = false
  }

  /** Reads the preferences again if the file changed (a hand edit). A broken file changes nothing. */
  function reloadIfChanged(): { changed: boolean; error?: string } {
    const text = readText(paths.settingsFile)
    if (text === undefined || text === seen) return { changed: false }
    seen = text
    const parsed = parseSettingsText(text)
    broken = !parsed.ok
    if (!parsed.ok) return { changed: false, error: parsed.error }
    const before = settingsText(settings)
    settings = applyPatch(settings, parsed.patch)
    return { changed: settingsText(settings) !== before }
  }

  /** `projects` carries the old per-project "permitir tudo" switch into the app setting once. */
  function load(projects: Project[]): AppSettings {
    const text = readText(paths.settingsFile)
    const obj = text === undefined ? undefined : parseObject(text)
    const split = splitOld(obj ?? {})
    const patch: SettingsPatch = fromFile(split.prefs).patch
    if (text === undefined) patch.allowAllThreads = projects.some((p) => (p as { allowAllThreads?: boolean }).allowAllThreads)
    broken = text !== undefined && !obj
    let rewrite = text === undefined || broken || split.old
    if (!patch.theme && existsSync(paths.themeFile)) {
      patch.theme = loadWindowTheme(paths.themeFile).id
      rewrite = true
    }
    const storedText = readText(paths.localFile)
    const stored = storedText === undefined ? undefined : parseObject(storedText)
    // what is still in the old file is newer than a local file from an interrupted migration
    const local = { ...stored, ...split.local } as LocalState
    settings = applyPatch(Object.fromEntries(LOCAL.filter((k) => local[k] !== undefined).map((k) => [k, local[k]])), patch)
    const lastSeen = seedLastSeen(settings.lastSeen, projects, new Date().toISOString())
    if (lastSeen) settings = { ...settings, lastSeen }
    seen = text
    try {
      // the state goes first: the old file only loses it once it is safe in the new one
      if (storedText !== localText(settings)) saveLocal()
      if (rewrite) savePrefs()
    } catch (e) {
      console.error('[settings]', e)
    }
    return settings
  }

  function update(patch: SettingsPatch): AppSettings {
    const local = LOCAL.some((k) => k in patch)
    const prefs = Object.keys(patch).some((k) => !(LOCAL as readonly string[]).includes(k))
    if (prefs) reloadIfChanged()
    settings = applyPatch(settings, patch)
    if (local) saveLocal()
    if (prefs) savePrefs()
    return settings
  }

  function replaceLocal(next: AppSettings): AppSettings {
    settings = next
    saveLocal()
    return settings
  }

  return {
    file: paths.settingsFile,
    get: (): AppSettings => settings,
    load,
    update,
    reloadIfChanged,
    /** The skills library repo (unset: the default). */
    setSkillsLibrary: (repo: string | undefined): AppSettings => replaceLocal({ ...settings, skillsLibrary: repo?.trim() || undefined }),
    /** a project removed from the app: its lastSeen entry goes, and it is no longer the one reopened at startup */
    forgetProject: (projectId: string, lastSeen: Record<string, string>): AppSettings =>
      replaceLocal({ ...settings, lastSeen, lastProjectId: settings.lastProjectId === projectId ? undefined : settings.lastProjectId }),
    /** the preferences file, written if it is not there */
    ensureFile: (): string => {
      reloadIfChanged()
      if (!existsSync(paths.settingsFile)) savePrefs()
      return paths.settingsFile
    }
  }
}
