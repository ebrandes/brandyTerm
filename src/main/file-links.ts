// Existence and safety of the paths chat messages name. Everything the renderer sends is checked here again.
import { realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, normalize, parse, relative, resolve, sep } from 'node:path'
import type { ResolvedPath } from '../shared/file-links.ts'
import { safeToOpen } from './open-safety.ts'
import { inside } from './paths.ts'

const MAX_PATH = 1024
const MAX_PATHS = 100
/** how many folders above a cited one a relative path may start at ("out/video.mp4" → the folder with "capas/") */
const CLIMB = 3

/** A normalized local path, or null: no URLs, no network shares, no control characters. */
export function cleanPath(raw: unknown, home = homedir()): string | null {
  if (typeof raw !== 'string' || !raw || raw.length > MAX_PATH || /[\x00-\x1f]/.test(raw)) return null
  // two or more letters before ":" is a scheme; one is a Windows drive
  if (/^[a-z][a-z0-9+.-]+:/i.test(raw) || /^[\\/]{2}/.test(raw)) return null
  // NTFS alternate streams ("a.exe:x.txt") would fool the extension check
  if (process.platform === 'win32' && raw.slice(2).includes(':')) return null
  return normalize(/^~(?=$|[\\/])/.test(raw) ? join(home, raw.slice(1)) : raw)
}

function look(path: string): { real: string; isDir: boolean } | null {
  try {
    const real = realpathSync(path)
    const stat = statSync(real)
    return stat.isFile() || stat.isDirectory() ? { real, isDir: stat.isDirectory() } : null
  } catch {
    return null
  }
}

/** The cited folder and a few above it, never the home folder or the disk's root. */
function withAncestors(dir: string, home: string): string[] {
  const out = [dir]
  for (let at = dirname(dir); out.length <= CLIMB && at !== home && at !== parse(at).root; at = dirname(at)) out.push(at)
  return out
}

/** Each path, in order of citation: relative ones start at the project folder, then at folders cited before. */
export function resolvePaths(root: string | null, raws: unknown[], home = homedir()): (ResolvedPath | null)[] {
  const realRoot = root === null ? null : (look(root)?.real ?? resolve(root))
  const cited: string[] = []
  return raws.slice(0, MAX_PATHS).map((raw) => {
    const clean = cleanPath(raw, home)
    if (!clean) return null
    const bases = isAbsolute(clean) ? [''] : [...(realRoot ? [realRoot] : []), ...new Set(cited.flatMap((d) => withAncestors(d, home)))]
    for (const base of bases) {
      const hit = look(base ? resolve(base, clean) : clean)
      if (!hit) continue
      cited.unshift(hit.isDir ? hit.real : dirname(hit.real))
      const found: ResolvedPath = { path: hit.real, kind: hit.isDir ? 'dir' : 'file', canOpen: safeToOpen(hit.real, hit.isDir) }
      if (realRoot && inside(realRoot, hit.real)) found.rel = relative(realRoot, hit.real).split(sep).join('/')
      return found
    }
    return null
  })
}

/** An absolute path that exists, as the renderer asks to reveal it (the link itself, not its target). */
export function existingPath(raw: unknown, home = homedir()): string | null {
  const clean = cleanPath(raw, home)
  return clean && isAbsolute(clean) && look(clean) ? clean : null
}

export function checkOpen(raw: unknown, home = homedir()): { ok: true; path: string } | { ok: false; error: string } {
  const clean = cleanPath(raw, home)
  const hit = clean && isAbsolute(clean) ? look(clean) : null
  if (!hit) return { ok: false, error: 'O arquivo não existe mais.' }
  if (!safeToOpen(hit.real, hit.isDir)) return { ok: false, error: 'Programas, scripts e tipos desconhecidos não são abertos pelo app; use mostrar na pasta.' }
  return { ok: true, path: hit.real }
}
