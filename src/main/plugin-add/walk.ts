import { copyFileSync, lstatSync, mkdirSync, readdirSync, readlinkSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { inside } from '../paths.ts'

export interface PackageEntry {
  /** relative to the package, always with "/" */
  rel: string
  path: string
  kind: 'file' | 'link' | 'modules'
  size: number
  mode: number
}

export const LIMITS = { files: 5000, bytes: 200 * 1024 * 1024 }
const TOO_BIG = 'Pacote grande demais para instalar pelo app (mais de 5000 arquivos ou 200 MB).'

/**
 * Every file and link of a package. Links are never followed, `.git` is left out and
 * `node_modules` is only reported: neither is ever copied.
 */
export function walkPackage(root: string): PackageEntry[] {
  const out: PackageEntry[] = []
  let bytes = 0
  const visit = (dir: string, prefix: string) => {
    for (const name of readdirSync(dir).sort()) {
      if (name === '.git') continue
      const path = join(dir, name)
      const rel = prefix + name
      const st = lstatSync(path)
      const entry = { rel, path, size: st.size, mode: st.mode }
      if (st.isSymbolicLink()) out.push({ ...entry, kind: 'link' })
      else if (name === 'node_modules' && st.isDirectory()) out.push({ ...entry, kind: 'modules' })
      else if (st.isDirectory()) visit(path, rel + '/')
      else if (st.isFile()) {
        bytes += st.size
        out.push({ ...entry, kind: 'file' })
      }
      if (out.length > LIMITS.files || bytes > LIMITS.bytes) throw new Error(TOO_BIG)
    }
  }
  visit(root, '')
  return out
}

/** `target` is `root` or something inside it, links resolved. False when it doesn't exist. */
export function contains(root: string, target: string): boolean {
  try {
    const r = realpathSync(root)
    const t = realpathSync(target)
    return t === r || inside(r, t)
  } catch {
    return false
  }
}

/** "name → target" when a link leaves the package; null when it stays inside. */
export function outsideLink(root: string, entry: PackageEntry): string | null {
  if (contains(root, entry.path)) return null
  const raw = readlinkSync(entry.path)
  const target = resolve(dirname(entry.path), raw)
  // a broken link that points inside is harmless
  return inside(resolve(root), target) ? null : `${entry.rel} → ${raw}`
}

/** Copies the plain files of `src` into `dest`; answers the links that pointed outside. */
export function copyPackage(src: string, dest: string): string[] {
  const links: string[] = []
  mkdirSync(dest, { recursive: true })
  for (const e of walkPackage(src)) {
    if (e.kind === 'link') {
      const out = outsideLink(src, e)
      if (out) links.push(out)
    }
    if (e.kind !== 'file') continue
    const to = join(dest, ...e.rel.split('/'))
    mkdirSync(dirname(to), { recursive: true })
    copyFileSync(e.path, to)
  }
  return links
}
