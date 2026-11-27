import { basename, join, posix } from 'node:path'
import type { PackageRisk, PluginInventory } from '../../shared/plugin-add.ts'
import { outsideLink, walkPackage, type PackageEntry } from './walk.ts'
import { frontField, hasManifest, manifestPath, readObject, readText, runsCommands, type Json } from './read.ts'
import { hooksOf, monitorsOf, serversOf, type Findings } from './inventory-config.ts'

export interface InventoryOptions {
  /** used when the package doesn't name itself */
  name?: string
  /** the folder is one loose skill: only its SKILL.md and files get installed, under skills/ */
  skill?: boolean
  /** manifest fields a marketplace entry gives a package that has no plugin.json */
  extra?: Json
  /** outside links already left behind when the folder was copied */
  links?: string[]
}

const SCRIPT = /\.(sh|bash|zsh|fish|command|py|rb|pl|php|lua|js|mjs|cjs|ts|mts|ps1|psm1|bat|cmd|vbs|exe|msi|dll|so|dylib|node|wasm|jar|applescript)$/i

// Windows has no executable bit: there the extension and bin/ are all there is
const isScript = (e: PackageEntry) =>
  SCRIPT.test(e.rel) || e.rel.startsWith('bin/') || (process.platform !== 'win32' && (e.mode & 0o111) !== 0)

/** The manifest's own paths for a kind of component, relative to the package, without "./". */
function declaredPaths(value: unknown): string[] {
  const list = Array.isArray(value) ? value : [value]
  return list.filter((v): v is string => typeof v === 'string').map((v) => posix.normalize(v).replace(/\/$/, ''))
}

/** Markdown files under the default folder or a declared path, as names without ".md". */
function markdownIn(files: PackageEntry[], folder: string, declared: unknown): { name: string; entry: PackageEntry }[] {
  const roots = [folder, ...declaredPaths(declared)]
  const out = new Map<string, PackageEntry>()
  for (const root of roots) {
    for (const entry of files) {
      if (!entry.rel.endsWith('.md')) continue
      if (entry.rel === root) out.set(posix.basename(root, '.md'), entry)
      else if (entry.rel.startsWith(root + '/')) out.set(entry.rel.slice(root.length + 1, -3), entry)
    }
  }
  return [...out].map(([name, entry]) => ({ name, entry }))
}

function skillsIn(files: PackageEntry[], declared: unknown, rootName: string): { name: string; entry: PackageEntry }[] {
  const roots = ['skills', ...declaredPaths(declared)]
  const rootDeclared = roots.includes('.')
  return files.flatMap((entry) => {
    if (posix.basename(entry.rel) !== 'SKILL.md') return []
    const folder = posix.dirname(entry.rel)
    const listed = roots.some((r) => folder === r || folder.startsWith(r + '/')) || (rootDeclared && folder === '.')
    return listed ? [{ name: folder === '.' ? rootName : posix.basename(folder), entry }] : []
  })
}

function riskOf(inv: Omit<PluginInventory, 'risk'>, unreadable: boolean): PackageRisk {
  if (unreadable || inv.hooks.length || inv.mcp.length || inv.lsp.length || inv.links.length) return 'alto'
  return inv.scripts.length || inv.inline.length ? 'medio' : 'baixo'
}

/** Lists what a package contains by reading its files. Nothing in it is run or imported. */
export function inventory(dir: string, opts: InventoryOptions = {}): PluginInventory {
  const all = walkPackage(dir)
  const files = all.filter((e) => e.kind === 'file')
  const found: Findings = { warnings: [], unreadable: false }
  const links = [...(opts.links ?? [])]
  let internal = false
  for (const e of all.filter((x) => x.kind === 'link')) {
    const out = outsideLink(dir, e)
    if (out) links.push(out)
    else internal = true
  }
  if (internal) found.warnings.push('Tem atalhos (symlinks) internos: o app não os copia, e algo pode faltar.')
  if (all.some((e) => e.kind === 'modules')) found.warnings.push('Tem node_modules: o app não copia nem instala dependências.')

  let manifest: Json = {}
  if (!opts.skill && hasManifest(dir)) {
    const read = readObject(manifestPath(dir))
    if (read) manifest = read
    else {
      found.warnings.push('.claude-plugin/plugin.json: não deu para ler')
      found.unreadable = true
    }
  } else if (!opts.skill) manifest = opts.extra ?? {}

  const scripts = files.filter(isScript).map((e) => e.rel)
  const pkg = readObject(join(dir, 'package.json'))
  const lifecycle = Object.keys((pkg?.scripts as Json | undefined) ?? {}).filter((k) => /^(pre|post)?(install|prepare)$/.test(k))
  if (lifecycle.length) found.warnings.push(`package.json tem ${lifecycle.join(', ')}: o app não roda npm install.`)

  const rootSkill = files.find((e) => e.rel === 'SKILL.md')
  const rootText = rootSkill ? readText(rootSkill.path) : ''
  const name = (typeof manifest.name === 'string' && manifest.name) || opts.name || basename(dir)
  const commands = opts.skill ? [] : markdownIn(files, 'commands', manifest.commands)
  const agents = opts.skill ? [] : markdownIn(files, 'agents', manifest.agents)
  const skills = opts.skill
    ? rootSkill ? [{ name: frontField(rootText, 'name') ?? name, entry: rootSkill }] : []
    : skillsIn(files, manifest.skills, name)
  const markdown = opts.skill ? files.filter((e) => e.rel.endsWith('.md')) : [...commands, ...agents, ...skills].map((x) => x.entry)

  const base = {
    name,
    version: typeof manifest.version === 'string' ? manifest.version : undefined,
    description: typeof manifest.description === 'string' ? manifest.description : frontField(rootText, 'description'),
    // a loose skill is copied under skills/: config files in it are never loaded
    hooks: opts.skill ? [] : [...hooksOf(dir, manifest.hooks, found), ...monitorsOf(dir, manifest.monitors, found)],
    mcp: opts.skill ? [] : serversOf(dir, '.mcp.json', 'mcpServers', manifest.mcpServers, found),
    lsp: opts.skill ? [] : serversOf(dir, '.lsp.json', 'lspServers', manifest.lspServers, found),
    commands: commands.map((c) => c.name),
    agents: agents.map((a) => a.name),
    skills: skills.map((s) => s.name),
    scripts,
    inline: [...new Set(markdown.filter((e) => runsCommands(readText(e.path))).map((e) => e.rel))].sort(),
    links,
    warnings: found.warnings,
    files: files.length,
  }
  return { ...base, risk: riskOf(base, found.unreadable) }
}
