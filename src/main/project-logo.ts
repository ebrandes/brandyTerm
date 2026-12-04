import { readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'

/**
 * The logo a project's folder already has, shown on its rail tile when the owner chose nothing.
 * Read only here: the renderer never touches the disk and gets a data URL.
 */

/** where a logo usually lives, in the order they are tried (spec, "Adendo: ícone do projeto") */
export const LOGO_CANDIDATES = [
  'logo.svg', 'logo.png', 'icon.svg', 'icon.png',
  'public/logo.svg', 'public/logo.png', 'public/favicon.svg', 'public/favicon.png', 'public/favicon.ico',
  'assets/logo.svg', 'assets/logo.png', 'assets/icon.svg', 'assets/icon.png',
  'build/icon.png', 'resources/icon.png'
] as const

/** a logo bigger than this is not a small icon: skipped */
export const LOGO_MAX = 512 * 1024

/** the image types a tile can show, by extension */
export const ICON_MIME: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
}

export interface LogoDeps {
  /** size and mtime of a regular file; null when missing or not a file */
  stat(file: string): { size: number; mtimeMs: number } | null
}

const fileStat: LogoDeps['stat'] = (file) => {
  try {
    const s = statSync(file)
    return s.isFile() ? { size: s.size, mtimeMs: s.mtimeMs } : null
  } catch {
    return null
  }
}

const fsDeps: LogoDeps = { stat: fileStat }

/** the first candidate that exists, is a file and is at most LOGO_MAX; null when none */
export function findLogo(dir: string, deps: LogoDeps = fsDeps): string | null {
  for (const rel of LOGO_CANDIDATES) {
    const file = join(dir, rel)
    const s = deps.stat(file)
    if (s && s.size <= LOGO_MAX) return file
  }
  return null
}

/** the file as a data URL with the MIME of its extension; null for other types, missing or bigger than max */
export function iconDataUrl(file: string, max = LOGO_MAX): string | null {
  const mime = ICON_MIME[extname(file).toLowerCase()]
  const s = mime ? fileStat(file) : null
  if (!mime || !s || s.size > max) return null
  try {
    return `data:${mime};base64,${readFileSync(file).toString('base64')}`
  } catch {
    return null
  }
}

/** data URLs by file path, read again only when the file's mtime or size changes */
export function logoCache(deps: LogoDeps = fsDeps) {
  const cache = new Map<string, { stamp: string; url: string | null }>()
  return {
    get(file: string, read: (file: string) => string | null = (f) => iconDataUrl(f)): string | null {
      const s = deps.stat(file)
      if (!s) {
        cache.delete(file)
        return null
      }
      const stamp = `${s.mtimeMs}:${s.size}`
      const hit = cache.get(file)
      if (hit?.stamp === stamp) return hit.url
      const url = read(file)
      cache.set(file, { stamp, url })
      return url
    },
    forget(file: string): void {
      cache.delete(file)
    }
  }
}
