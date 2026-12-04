// What a remote device may see of the app state, and which calls it may make about which projects. Pure.
import { homedir } from 'node:os'
import type { AppState } from '../../shared/types.ts'
import { isAddedId } from '../../shared/plugin-add.ts'
import { hiddenFromRemote } from './hidden.ts'
import type { ConnectorView, RemoteConnectorView } from '../../shared/connectors.ts'
import { SCOPED, UNSCOPED, projectOf } from '../../shared/remote/scope.ts'

export { projectOf }

export const HIDDEN = 'Projeto não disponível remotamente'
export const OUTSIDE = 'Fora do projeto'

// Settings a remote device may see (allowlist: anything new stays local until listed here).
const SETTINGS_SHOWN = ['keepAwake', 'allowAllThreads', 'idleCompact', 'theme'] as const

/**
 * The state a paired client gets, as an allowlist: visible projects, agents, accounts without secrets, the user
 * plugins of visible projects and the settings listed above. Installed plugins (local folders, report paths), the
 * machine and any field added later stay on the host until listed here.
 */
export function filterState(s: AppState, home: string = homedir()): AppState {
  const { accounts, settings } = s
  const hidden = hiddenFromRemote(home)
  const out: AppState = { projects: s.projects.filter(p => !hidden(p)), agents: s.agents, plugins: [] }
  if (accounts) {
    out.accounts = {
      list: accounts.list.map(a => ({
        id: a.id, label: a.label, kind: a.kind, plan: a.plan,
        fiveHour: a.fiveHour, sevenDay: a.sevenDay, limitedUntil: a.limitedUntil
      })),
      activeId: accounts.activeId,
      autoSwitch: accounts.autoSwitch
    }
  }
  if (s.userPlugins) {
    const paths = new Set(out.projects.map(p => p.path).filter((p): p is string => !!p))
    // where an added plugin came from can be a folder of this machine
    const list = s.userPlugins.list.filter(u => pluginVisible(u.id, paths)).map(({ source: _s, ...u }) => u)
    out.userPlugins = { ...s.userPlugins, list }
  }
  // always there, idle or not: it is how a paired machine knows this version takes install and update
  out.agentAction = s.agentAction ?? { status: null }
  if (s.memory) {
    // this machine decides its own queue: the client shows its meter and park button, for visible threads only
    const visible = new Set(out.projects.flatMap(p => (p.threads ?? []).map(t => t.id)))
    out.memory = { ...s.memory, threads: s.memory.threads.filter(t => visible.has(t.threadId)) }
  }
  if (s.connectors) {
    // only what the "Só em <máquina>" warning needs: no command, args, url, key names, projects or login cards.
    // The narrower shape (RemoteConnectorView) is what a client reads; AppState types the full one.
    const list: RemoteConnectorView[] = s.connectors.list.map(({ id, name, description, preset, enabled, status, toolCount }) => ({
      id, name, description, preset, enabled, status, toolCount
    }))
    out.connectors = { list: list as ConnectorView[], logins: [] }
  }
  if (settings) {
    const shown: Record<string, unknown> = {}
    for (const k of SETTINGS_SHOWN) if (k in settings) shown[k] = settings[k]
    out.settings = shown
  }
  return out
}

/** A project-installed plugin id is `${key}#${projectPath}`: visible only when that path is a visible project's. */
function pluginVisible(id: string, visiblePaths: Set<string>): boolean {
  const i = id.indexOf('#')
  return i < 0 || visiblePaths.has(id.slice(i + 1))
}

/** Remote file mentions stay inside the project: no absolute, home-relative or `..` queries. */
function queryInside(arg: unknown): boolean {
  const q = isObj(arg) ? String(arg.query ?? '') : ''
  return !(q.startsWith('/') || q.startsWith('~') || q.split(/[\\/]/).includes('..'))
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

export type Authorized = { ok: true; arg: unknown } | { ok: false; error: string }

/** Decides whether a remote call may proceed, and with which argument (archive:list is filtered). */
export function authorize(channel: string, arg: unknown, state: AppState, home: string = homedir()): Authorized {
  const hidden = hiddenFromRemote(home)
  const visible = (id: string): boolean => state.projects.some(p => p.id === id && !hidden(p))
  if (channel === 'archive:list') {
    return { ok: true, arg: Array.isArray(arg) ? arg.filter((id): id is string => typeof id === 'string' && visible(id)) : [] }
  }
  if (channel === 'userPlugins:set') {
    const id = isObj(arg) ? arg.id : undefined
    if (typeof id !== 'string') return { ok: false, error: HIDDEN }
    // what was added here is only turned on here: its code runs on this machine
    if (isAddedId(id) && isObj(arg) && arg.on) return { ok: false, error: HIDDEN }
    const paths = new Set(state.projects.filter(p => p.path && !hidden(p)).map(p => p.path as string))
    return pluginVisible(id, paths) ? { ok: true, arg } : { ok: false, error: HIDDEN }
  }
  if (channel in SCOPED) {
    const id = projectOf(channel, arg)
    if (id === null || !visible(id)) return { ok: false, error: HIDDEN }
    if (channel === 'fs:list' && !queryInside(arg)) return { ok: false, error: OUTSIDE }
    return { ok: true, arg }
  }
  return UNSCOPED.has(channel) ? { ok: true, arg } : { ok: false, error: HIDDEN }
}
