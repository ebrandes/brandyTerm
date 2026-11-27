// The "add plugin" channels. All of them are local only (see rpc/channels.ts).
import { homedir } from 'node:os'
import { dialog, type BrowserWindow } from 'electron'
import type { ScanResult } from '../security.ts'
import { scanDir } from '../security.ts'
import type { Engine } from '../engine.ts'
import { diagLog } from '../diag-log.ts'
import { discoverPlugins, OWN_PLUGIN_NAMES } from '../plugins.ts'
import { registry } from '../rpc/registry.ts'
import { ruleOf } from '../rpc/channels.ts'
import { loadUserPlugins, setUserPlugin, userPluginsState } from '../user-plugins.ts'
import { toggle } from '../skills/view.ts'
import { refreshSkills, toggleDeps } from '../skills/wiring.ts'
import { createAddSession, type InstallArgs } from './session.ts'
import { asyncGit } from './git.ts'
import { install, remove, type ActionDeps } from './actions.ts'

export interface PluginAddIpcDeps {
  engine: Engine
  getWin: () => BrowserWindow | null
  pushState: () => void
  userData: string
}

const NO_SCANNER: ScanResult = { ok: false, counts: {}, blocked: true, error: 'Claude Security ausente: rode npm run plugins' }

export function registerPluginAddIpc({ engine, getWin, pushState, userData }: PluginAddIpcDeps): void {
  const session = createAddSession({
    userData,
    home: homedir(),
    git: asyncGit,
    reserved: () => new Set([...OWN_PLUGIN_NAMES, 'pessoal', ...userPluginsState().list.map((p) => p.name)]),
    scan: (dir) => {
      const scanner = discoverPlugins().find((p) => p.scanner)?.dir
      return scanner ? scanDir(dir, scanner) : Promise.resolve(NO_SCANNER)
    },
  })
  const actions: ActionDeps = {
    userData,
    session,
    setOn: setUserPlugin,
    refresh: () => {
      loadUserPlugins()
      engine.state.userPlugins = userPluginsState()
      refreshSkills(engine)
      pushState()
    },
    projects: () => engine.state.projects,
    enableIn: (path, id) => toggle(path, id, true, toggleDeps(engine, path)),
    log: (level, message, data) => diagLog('plugins', level, message, data),
  }
  const text = (v: unknown) => String(v ?? '')

  registry.add('pluginAdd:pick-folder', async () => {
    const opts = { title: 'Escolher a pasta do plugin ou da skill', properties: ['openDirectory' as const] }
    const win = getWin()
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return res.canceled ? null : (res.filePaths[0] ?? null)
  }, ruleOf('pluginAdd:pick-folder'))
  registry.add('pluginAdd:analyze', async (a: { origin: string }) => {
    const origin = text(a?.origin)
    const r = await session.analyze(origin)
    diagLog('plugins', r.ok ? 'info' : 'warn', 'análise de plugin', r.ok ? { origin, items: r.analysis.items.length } : { origin, erro: r.erro })
    return r
  }, ruleOf('pluginAdd:analyze'))
  registry.add('pluginAdd:inspect', (a: { token: string; key: string }) =>
    session.inspect(text(a?.token), text(a?.key)), ruleOf('pluginAdd:inspect'))
  registry.add('pluginAdd:scan', (a: { token: string; key: string }) =>
    session.scan(text(a?.token), text(a?.key)), ruleOf('pluginAdd:scan'))
  registry.add('pluginAdd:install', (a: InstallArgs & { projectId?: string }) => install(actions, {
    token: text(a?.token), key: text(a?.key), confirmed: a?.confirmed === true, force: a?.force === true,
    projectId: a?.projectId ? text(a.projectId) : undefined,
  }), ruleOf('pluginAdd:install'))
  registry.add('pluginAdd:cancel', (token: string) => session.cancel(text(token)), ruleOf('pluginAdd:cancel'))
  registry.add('pluginAdd:remove', (id: string) => remove(actions, text(id)), ruleOf('pluginAdd:remove'))
}
