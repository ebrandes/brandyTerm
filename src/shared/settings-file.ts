// The settings file people read, edit, export and import: flat keys, preferences only. What is not in
// the table below never goes in or out of it (state, secrets, paths, remote access). No Electron.
import { DEFAULT_IDLE_COMPACT } from './idle.ts'
import { clampReservePct, MAX_RESERVE_PCT, MIN_RESERVE_PCT } from './memory-admit.ts'
import { themeOf, type ThemeId } from './themes.ts'
import type { AppSettings, IdleCompactCfg, SettingsPatch } from './app-settings.ts'

export const SETTINGS_VERSION = 1
export const MAX_SETTINGS_BYTES = 64 * 1024

interface Key {
  /** the value the file shows; undefined: leave the key out */
  read: (s: AppSettings) => unknown
  valid: (v: unknown) => boolean
  write: (patch: SettingsPatch, v: unknown) => void
}

const isBool = (v: unknown): boolean => typeof v === 'boolean'
const isInt = (min: number, max: number) => (v: unknown): boolean => Number.isInteger(v) && (v as number) >= min && (v as number) <= max

type BoolName = 'allowAllThreads' | 'keepAwake' | 'notifications' | 'codeMode' | 'conciseOutput' | 'threadManager'

const bool = (name: BoolName, fallback: boolean): Key => ({
  read: (s) => s[name] ?? fallback,
  valid: isBool,
  write: (p, v) => void (p[name] = v as boolean)
})

const idle = (name: keyof IdleCompactCfg, valid: Key['valid']): Key => ({
  read: (s) => s.idleCompact?.[name] ?? DEFAULT_IDLE_COMPACT[name],
  valid,
  write: (p, v) => void (p.idleCompact = { ...p.idleCompact, [name]: v })
})

/** in the order the file shows them */
const KEYS: Record<string, Key> = {
  theme: {
    read: (s) => s.theme,
    valid: (v) => themeOf(v).id === v,
    write: (p, v) => void (p.theme = v as ThemeId)
  },
  allowAllThreads: bool('allowAllThreads', false),
  keepAwake: bool('keepAwake', true),
  notifications: bool('notifications', true),
  idleCompact: idle('enabled', isBool),
  idleCompactMinutes: idle('minutes', isInt(1, 120)),
  idleCompactMinTokens: idle('minTokens', isInt(0, 2_000_000)),
  codeMode: bool('codeMode', true),
  conciseOutput: bool('conciseOutput', false),
  threadManager: bool('threadManager', true),
  memoryReservePct: {
    read: (s) => clampReservePct(s.memoryReservePct),
    valid: isInt(MIN_RESERVE_PCT, MAX_RESERVE_PCT),
    write: (p, v) => void (p.memoryReservePct = v as number)
  }
}

export function toFile(settings: AppSettings): Record<string, unknown> {
  const out: Record<string, unknown> = { version: SETTINGS_VERSION }
  for (const [name, key] of Object.entries(KEYS)) {
    const value = key.read(settings)
    if (value !== undefined) out[name] = value
  }
  return out
}

export const settingsText = (settings: AppSettings): string => `${JSON.stringify(toFile(settings), null, 2)}\n`

export interface ParsedSettings {
  patch: SettingsPatch
  /** file keys in the patch */
  applied: string[]
  ignored: string[]
  invalid: string[]
}

export function fromFile(obj: Record<string, unknown>): ParsedSettings {
  const out: ParsedSettings = { patch: {}, applied: [], ignored: [], invalid: [] }
  for (const [name, value] of Object.entries(obj)) {
    if (name === 'version') continue
    const key = Object.hasOwn(KEYS, name) ? KEYS[name] : undefined
    if (!key) out.ignored.push(name)
    else if (!key.valid(value)) out.invalid.push(name)
    else {
      key.write(out.patch, value)
      out.applied.push(name)
    }
  }
  return out
}

export const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Never throws. */
export function parseSettingsText(text: string): ({ ok: true } & ParsedSettings) | { ok: false; error: string } {
  if (new TextEncoder().encode(text).length > MAX_SETTINGS_BYTES) return { ok: false, error: 'Conteúdo grande demais para ser de configurações (limite de 64 KB).' }
  let obj: unknown
  try {
    obj = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (e) {
    return { ok: false, error: `Não é um JSON válido: ${(e as Error).message}` }
  }
  if (!isObject(obj)) return { ok: false, error: 'Precisa ser um objeto JSON, como { "keepAwake": true }.' }
  return { ok: true, ...fromFile(obj) }
}
