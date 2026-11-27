import { lstatSync, readlinkSync, realpathSync, statSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import type { Attachment } from '../../shared/types.ts'

/**
 * Nothing from ~/notas/Vivo may reach Gemini. agy's own deny rule is case-sensitive, so it only
 * holds while the folder is outside the workspace: this is the app's side of the block.
 */

const missing = (e: unknown) => ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '')

/**
 * The real path, also for a path whose last parts do not exist yet, following broken shortcuts to
 * where they point. undefined when it cannot tell.
 */
export function follow(path: string, hops = 0): string | undefined {
  const abs = resolve(path)
  try {
    return realpathSync.native(abs)
  } catch (e) {
    if (!missing(e) || hops > 200) return undefined
  }
  try {
    if (lstatSync(abs).isSymbolicLink()) return follow(resolve(dirname(abs), readlinkSync(abs)), hops + 1)
  } catch (e) {
    if (!missing(e)) return undefined
  }
  const up = dirname(abs)
  if (up === abs) return abs
  const parent = follow(up, hops + 1)
  return parent === undefined ? undefined : join(parent, basename(abs))
}

const real = (path: string) => follow(path) ?? resolve(path)

const unread = (path: string) => `Antigravity não roda nesta pasta: não consegui examinar ${path} para garantir que não leva a ~/notas/Vivo`

/** without knowing where Vivo is on disk there is no telling what leads there */
export function lost(home: string): string | undefined {
  const dir = join(home, 'notas', 'Vivo')
  const target = follow(dir)
  if (target === undefined) return unread(dir)
  try {
    statSync(target)
  } catch (e) {
    if (!missing(e)) return unread(dir)
  }
  return undefined
}

/** The folder as written and, when it is a shortcut, where it really is. */
export function vivoDirs(home: string = homedir()): string[] {
  const dir = join(home, 'notas', 'Vivo')
  const target = real(dir)
  return target.toLowerCase() === join(real(home), 'notas', 'Vivo').toLowerCase() ? [dir] : [dir, target]
}

// macOS and Windows ignore case by default; comparing without it only refuses more
const fold = (p: string) => p.normalize('NFC').toLowerCase()
const within = (path: string, dir: string) => path === dir || path.startsWith(dir.endsWith(sep) ? dir : dir + sep)

/** what the disk says a path is: the same for every way of writing it */
function identity(path: string): string | undefined {
  try {
    const s = statSync(path, { bigint: true })
    return `${s.dev}:${s.ino}`
  } catch {
    return undefined
  }
}

/** identities of a path and of the folders above it; parts that do not exist have none */
function lineage(path: string): (string | undefined)[] {
  const up = dirname(path)
  return [identity(path), ...(up === path ? [] : lineage(up))]
}

/**
 * Does a path reach Vivo: is it, is it inside, or does it contain the folder? By text, and by
 * identity because macOS has a second path to the same folder (/System/Volumes/Data/...).
 */
export function reacher(home: string): (path: string) => boolean {
  const dirs = vivoDirs(home).flatMap((d) => [fold(d), fold(real(d))])
  const roots = new Set(vivoDirs(home).map(identity).filter(Boolean))
  const above = new Set(vivoDirs(home).flatMap((d) => lineage(real(d))).filter(Boolean))
  return (path) => {
    const f = fold(path)
    if (dirs.some((d) => within(f, d) || within(d, f))) return true
    const ids = lineage(path)
    return (ids[0] !== undefined && above.has(ids[0])) || ids.some((i) => i !== undefined && roots.has(i))
  }
}

const MAX_ENTRIES = 300_000

/** undefined when it cannot tell */
const isDir = (path: string): boolean | undefined => {
  try {
    return statSync(path).isDirectory()
  } catch (e) {
    return missing(e) ? false : undefined
  }
}

/**
 * Looks for a shortcut under the workspace that leads to Vivo, into it or to a folder above it,
 * following shortcuts to other folders. Past `max` entries it cannot tell, so it refuses.
 */
export async function vivoLinkBlock(cwd: string, home: string = homedir(), max = MAX_ENTRIES): Promise<string | undefined> {
  const unknown = lost(home)
  if (unknown) return unknown
  const reaches = reacher(home)
  const seen = new Set<string>()
  const queue = [real(cwd)]
  let count = 0
  while (queue.length) {
    const dir = queue.pop()!
    if (seen.has(dir)) continue
    seen.add(dir)
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch (e) {
      if (!missing(e)) return unread(dir)
      continue
    }
    count += entries.length
    if (count > max) return 'Antigravity não roda nesta pasta: grande demais para garantir que nenhum atalho leva a ~/notas/Vivo'
    for (const e of entries) {
      const path = join(dir, e.name)
      if (e.isDirectory()) queue.push(path)
      if (!e.isSymbolicLink()) continue
      const target = follow(path)
      if (target === undefined) return unread(path)
      if (reaches(target)) {
        return `Antigravity não roda nesta pasta: o atalho ${path} leva a ~/notas/Vivo`
      }
      const folder = isDir(target)
      if (folder === undefined) return unread(path)
      if (folder) queue.push(target)
    }
  }
  return undefined
}

/** Why this run must not reach Antigravity, or undefined when it may. */
export function vivoBlock(cwd: string, attachments: Attachment[], home: string = homedir()): string | undefined {
  const unknown = lost(home) ?? (follow(cwd) === undefined ? unread(cwd) : undefined)
  if (unknown) return unknown
  const reaches = reacher(home)
  if (reaches(resolve(cwd)) || reaches(real(cwd))) {
    return 'Antigravity não roda nesta pasta: ela é, está dentro ou contém ~/notas/Vivo, que não pode ir para o Gemini'
  }
  if (attachments.length) {
    return 'Antigravity não recebe anexos: não dá para garantir que o arquivo não veio de ~/notas/Vivo. Use outro agente'
  }
  return undefined
}
