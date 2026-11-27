// The parts of a plugin that run by themselves: hooks, monitors, MCP and LSP servers.
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { HookInfo, ServerInfo } from '../../shared/plugin-add.ts'
import { contains } from './walk.ts'
import { isObject, readText, type Json } from './read.ts'

export interface Findings {
  warnings: string[]
  /** some config exists but couldn't be read: assume the worst */
  unreadable: boolean
}

/** The default file plus whatever the manifest declares (a path, an inline object or a list of both). */
function configs(dir: string, standard: string, declared: unknown, f: Findings): unknown[] {
  const out: unknown[] = []
  const seen = new Set<string>()
  const load = (rel: string, optional: boolean) => {
    const file = resolve(dir, rel)
    if (seen.has(file)) return
    seen.add(file)
    if (optional && !existsSync(file)) return
    if (!contains(dir, file)) {
      f.warnings.push(`${rel}: aponta para fora do pacote ou não existe (não foi lido)`)
      f.unreadable = true
      return
    }
    try {
      out.push(JSON.parse(readText(file)))
    } catch {
      f.warnings.push(`${rel}: não deu para ler`)
      f.unreadable = true
    }
  }
  load(standard, true)
  for (const item of Array.isArray(declared) ? declared : [declared]) {
    if (typeof item === 'string') load(item, false)
    else if (isObject(item)) out.push(item)
  }
  return out
}

const unwrap = (v: unknown, key: string): Json => {
  if (!isObject(v)) return {}
  return isObject(v[key]) ? (v[key] as Json) : v
}

function commandLine(v: unknown): string {
  if (!isObject(v)) return String(v)
  if (typeof v.command === 'string') {
    const args = Array.isArray(v.args) ? v.args.map(String) : []
    return [v.command, ...args].join(' ')
  }
  if (typeof v.url === 'string') return v.url
  if (typeof v.prompt === 'string') return `prompt: ${v.prompt}`
  return JSON.stringify(v)
}

export function hooksOf(dir: string, declared: unknown, f: Findings): HookInfo[] {
  const out: HookInfo[] = []
  for (const config of configs(dir, join('hooks', 'hooks.json'), declared, f)) {
    for (const [event, groups] of Object.entries(unwrap(config, 'hooks'))) {
      for (const group of Array.isArray(groups) ? groups : []) {
        const list = isObject(group) && Array.isArray(group.hooks) ? group.hooks : [group]
        for (const hook of list) out.push({ event, command: commandLine(hook) })
      }
    }
  }
  return out
}

/** Monitors run a command in the background for the whole session: listed with the hooks. */
export function monitorsOf(dir: string, declared: unknown, f: Findings): HookInfo[] {
  return configs(dir, join('monitors', 'monitors.json'), declared, f).flatMap((c) => {
    const list = Array.isArray(c) ? c : isObject(c) && Array.isArray(c.monitors) ? c.monitors : [c]
    return list.map((m) => ({ event: 'monitor', command: commandLine(m) }))
  })
}

export function serversOf(dir: string, standard: string, key: string, declared: unknown, f: Findings): ServerInfo[] {
  // an .mcpb bundle is a binary package of a server: nothing to read inside
  const items = (Array.isArray(declared) ? declared : [declared]) as unknown[]
  const bundles = items.filter((d): d is string => typeof d === 'string' && /\.(mcpb|dxt)$/i.test(d))
  const rest = items.filter((d) => !bundles.includes(d as string))
  const out = new Map<string, string>(bundles.map((b) => [b, 'pacote .mcpb (conteúdo não analisado)']))
  for (const config of configs(dir, standard, rest, f)) {
    for (const [name, server] of Object.entries(unwrap(config, key))) out.set(name, commandLine(server))
  }
  return [...out].map(([name, command]) => ({ name, command }))
}
