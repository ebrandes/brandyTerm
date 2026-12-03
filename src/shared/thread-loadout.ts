// What a thread has at hand, told from the app state. It follows the load rules of the main
// process (engine.pluginsFor, user-plugins.userPluginDirs, skills/project-dirs).
import { activeIn } from './connector-scope.ts'
import type { AppState, Project, Thread } from './types.ts'

export type LoadoutSource = Pick<AppState, 'plugins' | 'userPlugins' | 'projectSkills' | 'connectors'>

export interface LoadoutItem {
  name: string
  detail: string
}

export interface ThreadLoadout {
  note?: string
  plugins: LoadoutItem[]
  connectors: LoadoutItem[]
  missing: { name: string; why: string }[]
}

const MCP_WHY = 'MCP de plugin não inicia nas threads; cadastre em Conectores'
const plain = (id: string) => id.split('#')[0]
const folder = (path: string) => path.split(/[\\/]/).filter(Boolean).pop()

function skillCount(n: number): string {
  return n ? `${n} ${n === 1 ? 'skill' : 'skills'}` : ''
}

function claudePlugins(source: LoadoutSource, project: Project, out: ThreadLoadout): void {
  const own = source.plugins.filter((p) => p.dir && p.kind !== 'tool' && !p.scanner)
  const ownNames = new Set(own.map((p) => p.name))
  for (const p of own) out.plugins.push({ name: p.name, detail: 'do app' })
  const user = source.userPlugins
  const view = source.projectSkills?.[project.id]
  const list = view?.hasList ? view : undefined
  const loaded = new Set<string>()
  const add = (name: string, detail: string) => {
    if (ownNames.has(name) || loaded.has(name)) return
    loaded.add(name)
    out.plugins.push({ name, detail })
  }
  // without a readable library the main process also brings the set from before the list
  if (!list || list.aviso) {
    if (user?.personal?.on) add('pessoal', `${skillCount(user.personal.skills) || 'comandos'} de ~/.claude`)
    // what this project's list turns off doesn't come back with the old set
    const off = new Set(list?.rows.filter((r) => !r.on).map((r) => r.id))
    for (const p of user?.list ?? [])
      if (p.on && !off.has(plain(p.id)) && (p.scope === 'user' || p.project === folder(project.path!))) add(p.name, skillCount(p.skills))
  }
  for (const r of list?.rows ?? []) {
    if (!r.on) continue
    if (r.installed) add(r.name, r.kind === 'skill' ? 'skill da biblioteca' : skillCount(r.skills))
    else if (!ownNames.has(r.name)) out.missing.push({ name: r.name, why: 'ligado na lista do projeto, mas não instalado' })
  }
  for (const p of user?.list ?? []) {
    if (!p.added || loaded.has(p.name) || ownNames.has(p.name)) continue
    if (p.scope === 'project' && p.project !== folder(project.path!)) continue
    if (list && p.on) out.missing.push({ name: p.name, why: 'instalado pelo “+”, mas fora da lista deste projeto' })
    else if (!p.on) out.missing.push({ name: p.name, why: 'instalado pelo “+”, mas desligado nas threads' })
  }
  const withMcp = [
    ...own.filter((p) => p.kind === 'mcp').map((p) => p.name),
    ...[...loaded].filter((name) => user?.list.some((p) => p.name === name && p.mcp))
  ]
  for (const name of withMcp) out.missing.push({ name: `MCP do plugin ${name}`, why: MCP_WHY })
}

function connectors(source: LoadoutSource, path: string, out: ThreadLoadout): void {
  for (const c of source.connectors?.list ?? []) {
    if (!c.enabled || !activeIn(c, path)) continue
    if (c.broken || c.problem) {
      out.missing.push({ name: c.name, why: c.problem ?? 'definição que não abre' })
      continue
    }
    const detail = c.status === 'precisa de login' ? 'pede login ao ser usado' : c.status === 'erro' ? 'último teste com erro' : ''
    out.connectors.push({ name: c.name, detail })
  }
}

/** Null when this state can't tell: a demo, no folder, or a project that runs on another machine. */
export function loadoutFor(source: LoadoutSource, project: Project, thread: Pick<Thread, 'agent'>): ThreadLoadout | null {
  if (project.demo || !project.path || project.machine?.remote) return null
  const out: ThreadLoadout = { plugins: [], connectors: [], missing: [] }
  if (thread.agent === 'antigravity') return { ...out, note: 'Antigravity não carrega plugins, skills nem conectores' }
  if (thread.agent === 'codex') out.note = 'Codex não carrega plugins nem skills do app'
  else claudePlugins(source, project, out)
  connectors(source, project.path, out)
  return out
}
