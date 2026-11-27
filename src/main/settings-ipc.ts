import { dialog, shell, type BrowserWindow } from 'electron'
import type { Engine } from './engine.ts'
import { appSettings, settingsStore } from './settings.ts'
import { applySettingsText, exportSettings, importSettings } from './settings-transfer.ts'
import { registry } from './rpc/registry.ts'
import { ruleOf } from './rpc/channels.ts'
import type { SettingsImportResult } from '../shared/types.ts'

const FILTERS = [{ name: 'JSON', extensions: ['json'] }]

/** the app and the screen take whatever the preferences are now */
function publish(engine: Engine): void {
  engine.state.settings = appSettings()
  engine.touch()
}

/** a settings.json edited outside the app applies when the user comes back */
export function refreshSettings(engine: Engine): void {
  const { changed, error } = settingsStore().reloadIfChanged()
  if (error) console.error('[settings]', error)
  if (changed) publish(engine)
}

/** the settings file: export, import and open (this machine's own user only) */
export function registerSettingsIpc(engine: Engine, getWin: () => BrowserWindow | null): void {
  registry.add('settings:export', async () => {
    const opts = { title: 'Exportar configurações', defaultPath: 'brandyterm-settings.json', filters: FILTERS }
    const win = getWin()
    const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (res.canceled || !res.filePath) return { ok: false }
    try {
      refreshSettings(engine)
      exportSettings(settingsStore(), res.filePath)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: `Não foi possível exportar: ${(e as Error).message}` }
    }
  }, ruleOf('settings:export'))
  registry.add('settings:import', async (): Promise<SettingsImportResult> => {
    const opts = { title: 'Importar configurações', properties: ['openFile' as const], filters: FILTERS }
    const win = getWin()
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (res.canceled || !res.filePaths[0]) return { ok: false, applied: [], ignored: [], invalid: [] }
    const result = importSettings(settingsStore(), res.filePaths[0])
    publish(engine)
    return result
  }, ruleOf('settings:import'))
  registry.add('settings:apply-text', async (text: unknown): Promise<SettingsImportResult> => {
    const result = applySettingsText(settingsStore(), text)
    if (result.ok) publish(engine)
    return result
  }, ruleOf('settings:apply-text'))
  registry.add('settings:open-file', async () => {
    // openPath answers with an error text instead of throwing
    const err = await shell.openPath(settingsStore().ensureFile())
    refreshSettings(engine)
    return err ? { ok: false, error: `Não foi possível abrir o arquivo: ${err}` } : { ok: true }
  }, ruleOf('settings:open-file'))
}
