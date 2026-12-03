// Previews of files anywhere on this disk. brandy-art://f/<token>/… serves only what the app window asked to
// see: the token is random, so a page shown in the viewer cannot name a file of its own choosing.
import { randomUUID } from 'node:crypto'
import { realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join } from 'node:path'
import type { FilePreview } from '../shared/file-preview.ts'
import { mediaMime } from '../shared/media-kinds.ts'
import { readContent, resolveInside } from './artifact-read.ts'
import { cleanPath } from './file-links.ts'
import { safeToOpen } from './open-safety.ts'

const MAX_OPEN = 300
/** token → previewed file, oldest first */
const open = new Map<string, string>()

function tokenOf(file: string): string {
  const known = [...open].find(([, f]) => f === file)?.[0]
  if (known) return known
  const token = randomUUID()
  open.set(token, file)
  if (open.size > MAX_OPEN) open.delete(open.keys().next().value!)
  return token
}

export function openPreview(raw: unknown, home = homedir()): FilePreview | null {
  const clean = cleanPath(raw, home)
  if (!clean || !isAbsolute(clean)) return null
  try {
    const path = realpathSync(clean)
    const stat = statSync(path)
    if (stat.isDirectory()) return { path, content: { kind: 'none', size: 0, folder: true }, url: '', canOpen: safeToOpen(path, true) }
    if (!stat.isFile()) return null
    const url = `brandy-art://f/${tokenOf(path)}/${encodeURIComponent(basename(path))}`
    return { path, content: readContent(path), url, canOpen: safeToOpen(path, false) }
  } catch {
    return null
  }
}

/** The file behind a brandy-art://f/ address: the previewed one, or media beside it (a document's pictures). */
export function previewFile(url: string): string | null {
  try {
    const u = new URL(url)
    if (u.protocol !== 'brandy-art:' || u.hostname !== 'f') return null
    const [, token, ...rest] = u.pathname.split('/')
    const file = open.get(token)
    if (!file) return null
    const rel = rest.map(decodeURIComponent).join('/')
    // the file itself, if it is still the one that was previewed
    if (rel === basename(file)) return realpathSync(join(dirname(file), rel)) === file ? file : null
    const beside = resolveInside(dirname(file), rel)
    return beside && mediaMime(beside) ? beside : null
  } catch {
    return null
  }
}
