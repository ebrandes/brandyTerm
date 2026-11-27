// Taking the preferences to a file and back. No Electron: the dialogs live in settings-ipc.ts.
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import type { SettingsImportResult } from '../shared/types.ts'
import { MAX_SETTINGS_BYTES, parseSettingsText, settingsText } from '../shared/settings-file.ts'
import type { createSettingsStore } from './settings-store.ts'

type Store = ReturnType<typeof createSettingsStore>

export function exportSettings(store: Store, to: string): void {
  store.reloadIfChanged()
  writeFileSync(to, settingsText(store.get()))
}

const failed = (error: string): SettingsImportResult => ({ ok: false, applied: [], ignored: [], invalid: [], error })

/** a file too big to be settings is not even read */
function readSmall(file: string): string {
  if (statSync(file).size > MAX_SETTINGS_BYTES) return ' '.repeat(MAX_SETTINGS_BYTES + 1)
  return readFileSync(file, 'utf8')
}

/** Never throws for a bad file: a file that cannot be used changes nothing and says why. */
export function importSettings(store: Store, from: string): SettingsImportResult {
  let text: string
  try {
    text = readSmall(from)
  } catch (e) {
    return failed(`Não foi possível ler o arquivo: ${(e as Error).message}`)
  }
  return applySettingsText(store, text)
}

/** The same checks for a file's content and for JSON pasted on the screen. */
export function applySettingsText(store: Store, text: unknown): SettingsImportResult {
  if (typeof text !== 'string') return failed('Cole o JSON como texto.')
  const parsed = parseSettingsText(text)
  if (!parsed.ok) return failed(parsed.error)
  try {
    store.update(parsed.patch)
  } catch (e) {
    return failed(`Não foi possível gravar as configurações: ${(e as Error).message}`)
  }
  return { ok: true, applied: parsed.applied, ignored: parsed.ignored, invalid: parsed.invalid }
}
