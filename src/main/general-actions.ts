// What the general chat does on disk: looks for a project folder and clones a repository.
import { existsSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, join, sep } from 'node:path'
import type { Project } from '../shared/types.ts'
import { spawnAction, type Exec } from './agent-actions.ts'
import { resolveCli } from './adapters/proc.ts'
import { loginPath } from './connectors/shell-path.ts'
import { compact, eligible } from './general-route.ts'

const SKIP = new Set(['node_modules', 'Library'])
const CLONE_TIMEOUT_MS = 600_000
const MAX_FOUND = 8

const fold = (p: string) => p.normalize('NFC').toLowerCase()

/** the user's notes are never a project the general chat looks for, opens or clones into */
export function inNotes(path: string, home: string): boolean {
  const notes = fold(join(home, 'notas'))
  const p = fold(path)
  return p === notes || p.startsWith(notes + sep)
}

export function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

const parents = (projects: Project[]) => eligible(projects).map((p) => dirname(p.path!))

export function searchRoots(projects: Project[], home: string): string[] {
  return [...new Set([...parents(projects), join(home, 'Projects')])]
}

/** folders called like `name`, up to two levels under each root; shortcuts are not followed */
export function findFolders(name: string, roots: string[], home: string): string[] {
  const want = compact(name)
  const found = new Set<string>()
  const visit = (dir: string, depth: number) => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (found.size >= MAX_FOUND) return
      if (!e.isDirectory() || e.name.startsWith('.') || SKIP.has(e.name)) continue
      const path = join(dir, e.name)
      if (inNotes(path, home)) continue
      if (compact(e.name) === want) found.add(path)
      else if (depth > 1 && !existsSync(join(path, '.git'))) visit(path, depth - 1)
    }
  }
  if (want) for (const root of roots) if (!inNotes(root, home)) visit(root, 2)
  return [...found]
}

/** a folder that does not exist yet, next to where most projects are */
export function cloneDest(name: string, projects: Project[], home: string): string {
  const count = new Map<string, number>()
  for (const p of parents(projects)) if (!inNotes(p, home) && p !== home) count.set(p, (count.get(p) ?? 0) + 1)
  const base = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? join(home, 'Projects')
  const safe = basename(name).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '') || 'projeto'
  let dest = join(base, safe)
  for (let n = 2; existsSync(dest); n++) dest = join(base, `${safe}-${n}`)
  return dest
}

export interface CloneRun {
  /** why it failed; undefined when the clone worked */
  done: Promise<string | undefined>
  cancel(): void
}

interface CloneDeps {
  exec?: Exec
  path?: () => Promise<string>
  timeoutMs?: number
  /** the gh executable on this PATH */
  gh?: (path: string) => string | undefined
}

const findGh = (path: string) => {
  const cli = resolveCli('gh', { path })
  return cli && !cli.prefix.length ? cli.cmd : undefined
}

/**
 * For github.com over https, git asks the user's gh for the credential, so private repositories
 * clone. The empty helper first drops the inherited ones, for that host only.
 */
function credential(url: string, gh: string | undefined): string[] {
  if (!gh || !url.startsWith('https://github.com/') || gh.includes("'")) return []
  const key = 'credential.https://github.com.helper='
  return ['-c', key, '-c', `${key}!'${gh.replace(/\\/g, '/')}' auth git-credential`]
}

/** no shell, never prompts; cancel and timeout reach everything git started */
export function cloneRepo(url: string, dest: string, { exec = spawnAction, path = loginPath, timeoutMs = CLONE_TIMEOUT_MS, gh = findGh }: CloneDeps = {}): CloneRun {
  let why = ''
  let stop: (() => void) | undefined
  const run = async () => {
    const PATH = await path()
    if (why) return why
    if (existsSync(dest)) return `A pasta ${dest} já existe`
    let last = ''
    const child = exec({ cmd: 'git', prefix: [] }, [...credential(url, gh(PATH)), 'clone', '--', url, dest], (line) => (last = line.slice(0, 300)), {
      path: PATH,
      env: { GIT_TERMINAL_PROMPT: '0' }
    })
    stop = child.cancel
    const timer = setTimeout(() => cancel('o clone demorou demais e foi interrompido'), timeoutMs)
    const code = await child.done
    clearTimeout(timer)
    return why || (code === 0 ? undefined : last || `git terminou com código ${code ?? 'desconhecido'}`)
  }
  const cancel = (reason: string) => {
    why ||= reason
    stop?.()
  }
  return { done: run().catch((e) => String(e)), cancel: () => cancel('clone cancelado') }
}
