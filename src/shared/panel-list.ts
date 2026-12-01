// The rows of the "/plugins", "/skills" and "/mcps" windows. What is loaded comes from loadoutFor
// (the "Disponível nesta thread" list) and, for skills, from the commands of the "/" menu.
import { ADDED_MARKET } from './plugin-add.ts'
import type { PanelKind } from './panel-commands.ts'
import { loadoutFor, type LoadoutSource, type ThreadLoadout } from './thread-loadout.ts'
import type { AgentId, Project, SlashCommand, UserPlugin } from './types.ts'

export interface PanelItem {
  name: string
  /** "pessoal", "projeto", "marketplace <name>", "do app" or "plugin <prefix>" */
  origin: string
  description: string
}

export interface PanelList {
  /** why the list is empty or shorter than expected */
  note?: string
  items: PanelItem[]
  missing: ThreadLoadout['missing']
  /** whether installing with the "+" would change what is listed here */
  install: boolean
}

const UNKNOWN = 'Não dá para listar daqui: demonstração, projeto sem pasta ou que roda em outra máquina'

const marketOf = (id: string): string => id.split('#')[0].split('@')[1] ?? ''

function userOrigin(p: Pick<UserPlugin, 'id' | 'scope'>): string {
  if (p.scope === 'project') return 'projeto'
  const market = marketOf(p.id)
  return market && market !== ADDED_MARKET ? `marketplace ${market}` : 'pessoal'
}

/** Origin and own description of a loaded plugin, found by the name the loadout (or a skill prefix) uses. */
function about(source: LoadoutSource, project: Project, name: string): { origin: string; description?: string } | null {
  const low = name.toLowerCase()
  const own = source.plugins.find((p) => p.id.toLowerCase() === low || p.name.toLowerCase() === low)
  if (own) return { origin: 'do app', description: own.note }
  if (name === 'pessoal') return { origin: 'pessoal', description: 'Skills e comandos de ~/.claude' }
  // the plugin generated for a project's library skills
  if (/^projeto-[0-9a-f]{12}$/.test(name)) return { origin: 'projeto' }
  const folder = project.path?.split(/[\\/]/).filter(Boolean).pop()
  const mine = (source.userPlugins?.list ?? []).filter((p) => p.name === name && (p.scope === 'user' || p.project === folder))
  const user = mine.find((p) => p.on) ?? mine[0]
  const row = source.projectSkills?.[project.id]?.rows.find((r) => r.name === name)
  if (user) return { origin: userOrigin(user), description: user.description || row?.description }
  if (!row) return null
  const market = marketOf(row.id)
  return { origin: market && market !== ADDED_MARKET ? `marketplace ${market}` : row.kind === 'skill' ? 'projeto' : 'pessoal', description: row.description }
}

function plugins(source: LoadoutSource, project: Project, loadout: ThreadLoadout): PanelItem[] {
  return loadout.plugins.map((p) => {
    const found = about(source, project, p.name)
    return { name: p.name, origin: found?.origin ?? 'do app', description: found?.description || p.detail }
  })
}

function skills(source: LoadoutSource, project: Project, commands: SlashCommand[]): PanelItem[] {
  return commands
    .filter((c) => c.skill)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => {
      const prefix = c.name.includes(':') ? c.name.slice(0, c.name.indexOf(':')) : ''
      const origin = c.source === 'project' || !prefix ? 'projeto' : (about(source, project, prefix)?.origin ?? `plugin ${prefix}`)
      return { name: `/${c.name}`, origin, description: c.description }
    })
}

function mcps(source: LoadoutSource, loadout: ThreadLoadout): PanelItem[] {
  return loadout.connectors.map((item) => {
    const c = source.connectors?.list.find((x) => x.name === item.name)
    return { name: item.name, origin: c?.projects?.length ? 'projeto' : 'pessoal', description: item.detail || c?.description || '' }
  })
}

/** What stays out, kept to the window it belongs to. */
function outOf(kind: PanelKind, source: LoadoutSource, loadout: ThreadLoadout): ThreadLoadout['missing'] {
  const connectors = new Set((source.connectors?.list ?? []).map((c) => c.name))
  const isMcp = (name: string) => connectors.has(name) || name.startsWith('MCP do plugin ')
  if (kind === 'skills') return []
  return loadout.missing.filter((m) => isMcp(m.name) === (kind === 'mcps'))
}

/** `agent` is the thread's, or the coordinator's. `commands` is what api.listCommands answered. */
export function panelList(kind: PanelKind, source: LoadoutSource, project: Project, agent: AgentId | undefined, commands: SlashCommand[]): PanelList {
  const loadout = loadoutFor(source, project, { agent: agent ?? 'claude' })
  const none = (note?: string): PanelList => ({ note, items: [], missing: [], install: false })
  // a project on another machine still reports its skills, through the routed command list
  if (!loadout) {
    const remote = kind === 'skills' && !project.demo && !!project.machine?.remote && agent !== 'codex' && agent !== 'antigravity'
    return remote ? { ...none(), items: skills(source, project, commands) } : none(UNKNOWN)
  }
  const blocked = agent === 'antigravity' || (agent === 'codex' && kind !== 'mcps')
  if (blocked) return none(loadout.note)
  const items = kind === 'plugins' ? plugins(source, project, loadout) : kind === 'skills' ? skills(source, project, commands) : mcps(source, loadout)
  return { items, missing: outOf(kind, source, loadout), install: true }
}
