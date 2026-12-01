// What is installed on disk: the user's own Claude Code plugins and skills, plus what the app's "+" copied.
// Free of electron, so tests run it over throwaway folders.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { UserPlugin } from '../shared/types.ts'
import { diagLogOnChange } from './diag-log.ts'
import { OWN_PLUGIN_NAMES } from './plugins.ts'
import { listAdded } from './plugin-add/store.ts'
import { countSkills } from './skills/count.ts'

export interface Found extends Omit<UserPlugin, 'on'> {
  dir: string
  projectPath?: string
}

export function readJson(p: string): any {
  try {
    return JSON.parse(readFileSync(p, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      diagLogOnChange(`json:${p}`, 'plugins', 'warn', 'JSON ilegível', { file: p, error: String(error) })
    }
    return null
  }
}

function list(dir: string): string[] {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}

const skillCount = (dir: string) => list(dir).filter((d) => existsSync(join(dir, d, 'SKILL.md'))).length
const mdCount = (dir: string) => list(dir).filter((f) => f.endsWith('.md')).length

function inspect(dir: string): Pick<Found, 'skills' | 'commands' | 'agents' | 'hooks' | 'mcp' | 'description'> {
  const m = readJson(join(dir, '.claude-plugin', 'plugin.json')) ?? {}
  return {
    skills: countSkills(dir),
    commands: mdCount(join(dir, 'commands')),
    agents: mdCount(join(dir, 'agents')),
    hooks: !!m.hooks || existsSync(join(dir, 'hooks', 'hooks.json')),
    mcp: !!m.mcpServers || existsSync(join(dir, '.mcp.json')),
    description: typeof m.description === 'string' ? m.description.slice(0, 200) : undefined
  }
}

/** Reads ~/.claude/plugins/installed_plugins.json: one entry per plugin and scope. */
export function scanInstalled(claudeHome: string, userData: string): Found[] {
  const data = readJson(join(claudeHome, 'plugins', 'installed_plugins.json'))
  const out: Found[] = []
  for (const [key, entries] of Object.entries<any[]>(data?.plugins ?? {})) {
    const name = key.split('@')[0]
    if (OWN_PLUGIN_NAMES.has(name) || !Array.isArray(entries)) continue
    for (const e of entries) {
      const dir = String(e?.installPath ?? '')
      if (!dir || !existsSync(join(dir, '.claude-plugin', 'plugin.json'))) {
        diagLogOnChange(`user:${key}:${dir}`, 'plugins', 'warn', 'plugin do usuário ignorado: sem .claude-plugin/plugin.json', { plugin: key, dir })
        continue
      }
      const projectPath = e.scope === 'user' ? undefined : String(e.projectPath ?? '')
      if (projectPath === '') continue
      out.push({
        id: projectPath ? `${key}#${projectPath}` : key,
        name,
        version: e.version ? String(e.version).slice(0, 12) : undefined,
        scope: projectPath ? 'project' : 'user',
        project: projectPath ? basename(projectPath) : undefined,
        dir,
        projectPath,
        ...inspect(dir)
      })
    }
  }
  out.push(...added(userData))
  return out.sort((a, b) => Number(a.scope === 'project') - Number(b.scope === 'project') || a.name.localeCompare(b.name))
}

/** What the app's "+" installed: copies under userData, always user-wide. */
function added(userData: string): Found[] {
  return listAdded(userData)
    .filter((p) => existsSync(join(p.dir, '.claude-plugin', 'plugin.json')))
    .map((p) => ({
      id: p.id,
      name: p.nome,
      version: readJson(join(p.dir, '.claude-plugin', 'plugin.json'))?.version?.toString().slice(0, 12),
      scope: 'user',
      added: true,
      source: p.origem,
      dir: p.dir,
      ...inspect(p.dir)
    }))
}

/** The loose skills and commands in ~/.claude, offered as the "pessoal" plugin; undefined without either folder. */
export function personalCounts(claudeHome: string): { skills: number; commands: number } | undefined {
  const skills = join(claudeHome, 'skills')
  const commands = join(claudeHome, 'commands')
  if (!existsSync(skills) && !existsSync(commands)) return undefined
  return { skills: skillCount(skills), commands: mdCount(commands) }
}
