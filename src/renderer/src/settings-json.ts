// "Ver como JSON": what the box shows, copying it and applying what was pasted. No DOM.
import { settingsText } from '../../shared/settings-file.ts'
import type { AppSettings, SettingsImportResult } from '../../shared/types.ts'
import { importSummary } from './settings-labels.ts'

export interface SettingsNote {
  text: string
  failed: boolean
}

/** only the keys of the settings file's table: never secrets, paths or state */
export const shownJson = (settings: AppSettings | undefined): string => (settings ? settingsText(settings) : '')

export async function copyJson(text: string, write: (t: string) => Promise<void>): Promise<SettingsNote> {
  try {
    await write(text)
    return { text: 'JSON copiado.', failed: false }
  } catch (e) {
    return { text: `Não foi possível copiar: ${(e as Error).message}`, failed: true }
  }
}

/** `clear`: the pasted text went in; with an error it stays, to be fixed */
export async function applyPasted(
  text: string,
  apply: (t: string) => Promise<SettingsImportResult>
): Promise<{ note: SettingsNote; clear: boolean }> {
  const r = await apply(text)
  return { note: { text: importSummary(r), failed: !r.ok }, clear: r.ok }
}
