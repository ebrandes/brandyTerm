import { existsSync, lstatSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { app } from 'electron'
import type { UserPlugin, UserPluginsState } from '../shared/types.ts'
import { diagLog, diagLogOnChange } from './diag-log.ts'
import { chosen, fallbackIds, fallbackInstalls, type Choice } from './skills/default-on.ts'
import { personalCounts, readJson, scanInstalled, type Found } from './plugin-scan.ts'
import { skillsPaths } from './skills/paths.ts'
import { projectDirs } from './skills/project-dirs.ts'

/**
 * The user's own Claude Code skills and plugins, offered to BrandyTerm threads.
 * Threads run with `--setting-sources project`, so nothing from ~/.claude loads by
 * itself; what the user turns on here is passed with `--plugin-dir`. Personal skills
 * (~/.claude/skills) are wrapped in a generated plugin named "pessoal". MCP servers
 * inside plugins stay off because threads run with --strict-mcp-config.
 */

const CLAUDE_HOME = join(homedir(), '.claude')

interface Prefs extends Choice {
  personal: boolean
}

let found: Found[] = []
let prefs: Prefs = { personal: true, on: [], off: [] }

const scan = () => scanInstalled(CLAUDE_HOME, app.getPath('userData'))
const prefsFile = () => join(app.getPath('userData'), 'thread-plugins.json')

/** Generated plugin whose skills/commands are links to ~/.claude/skills and ~/.claude/commands. */
function personalDir(): string | null {
  const dir = join(app.getPath('userData'), 'personal-skills')
  const parts = ['skills', 'commands'].filter((p) => existsSync(join(CLAUDE_HOME, p)))
  if (!parts.length) return null
  try {
    mkdirSync(join(dir, '.claude-plugin'), { recursive: true })
    const manifest = join(dir, '.claude-plugin', 'plugin.json')
    if (!existsSync(manifest)) writeFileSync(manifest, JSON.stringify({ name: 'pessoal', version: '1.0.0', description: 'Skills e comandos de ~/.claude' }))
    for (const p of parts) {
      const link = join(dir, p)
      if (existsSync(link)) continue
      // a dangling link fails existsSync but still occupies the path
      try {
        if (lstatSync(link)) rmSync(link, { force: true })
      } catch {
        // nothing there
      }
      symlinkSync(join(CLAUDE_HOME, p), link, process.platform === 'win32' ? 'junction' : 'dir')
    }
    return dir
  } catch (error) {
    diagLogOnChange('skills:personal', 'skills', 'error', 'falha ao montar as skills pessoais', { dir, error: String(error) })
    return null
  }
}

export function loadUserPlugins(): void {
  const saved = readJson(prefsFile())
  const ids = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])
  if (saved) prefs = { personal: saved.personal !== false, on: ids(saved.on), off: ids(saved.off) }
  found = scan()
  // re-read on every focus and on disk changes: only a different result is worth a line
  diagLogOnChange('plugins:user', 'plugins', 'info', 'plugins do usuário lidos', {
    found: found.map((f) => f.id), on: prefs.on, personal: prefs.personal
  })
}

export function userPluginsState(): UserPluginsState {
  const personal = personalCounts(CLAUDE_HOME)
  return {
    personal: personal && { ...personal, on: prefs.personal },
    list: found.map(({ dir: _d, projectPath: _p, ...f }) => ({ ...f, on: chosen(f, prefs) }))
  }
}

/** Turns a plugin (or "personal") on or off for threads; also re-reads what is installed. */
export function setUserPlugin(id: string, on: boolean): void {
  if (id === 'personal') prefs.personal = on
  else {
    const set = (list: string[], has: boolean) => (has ? [...new Set([...list, id])] : list.filter((x) => x !== id))
    prefs.on = set(prefs.on, on)
    prefs.off = set(prefs.off, !on)
  }
  try {
    writeFileSync(prefsFile(), JSON.stringify(prefs, null, 2))
  } catch (error) {
    diagLog('plugins', 'error', 'falha ao salvar a escolha de plugins', { id, on, error })
    throw error
  }
  diagLog('plugins', 'info', on ? 'plugin ligado nas threads' : 'plugin desligado nas threads', { id })
  found = scan()
}

/** Installed plugins by plain id (no `#project`), preferring the user-scope install. */
export function installedMap(): Map<string, string> {
  const out = new Map<string, string>()
  for (const f of found) {
    const id = f.id.split('#')[0]
    if (f.scope === 'user' || !out.has(id)) out.set(id, f.dir)
  }
  return out
}

/** Plain ids on in `projectPath` for its threads without a list: thread-plugins.json plus the defaults. */
export function fallbackOn(projectPath: string): Set<string> {
  return fallbackIds(found, prefs, projectPath)
}

/**
 * Plugin dirs for a thread in `projectPath`. A project with `.brandyterm/skills.json` gets
 * what its list resolves to; one without a list (or with a broken one) keeps the old
 * behaviour: the plugins turned on in thread-plugins.json, the default ones and "pessoal".
 */
export function userPluginDirs(projectPath: string | null): string[] {
  const dirs = fallbackInstalls(found, prefs, projectPath).map((f) => f.dir)
  const personal = prefs.personal ? personalDir() : null
  const old = personal ? [personal, ...dirs] : dirs
  if (projectPath) {
    try {
      // without a readable catalog the list's base is unknown: the old set comes along
      const own = projectDirs(projectPath, skillsPaths(app.getPath('userData')), installedMap(), process.platform, old)
      if (own) return own
    } catch (error) {
      diagLogOnChange(`skills:project:${projectPath}`, 'skills', 'error', 'falha ao montar as skills do projeto', { projectPath, error: String(error) })
    }
  }
  return old
}
