import { readFileSync, realpathSync, statSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import type { ArtifactContent, ArtifactKind } from '../shared/types.ts'
import { inside } from './paths.ts'
import { mediaKindOf } from '../shared/media-kinds.ts'

/** Reading a thread's artifact for the viewer. Pure: no Electron here. */

export const MAX_ARTIFACT = 2 * 1024 * 1024

const KINDS: Record<string, ArtifactKind> = {
  '.md': 'md',
  '.markdown': 'md',
  '.mmd': 'mermaid',
  '.mermaid': 'mermaid',
  '.html': 'html',
  '.htm': 'html',
  '.svg': 'svg'
}

/** How the viewer renders a file, from its extension. */
export function artifactKind(path: string): { kind: ArtifactKind; lang?: string } {
  const ext = extname(path).toLowerCase()
  const kind = KINDS[ext]
  return kind ? { kind } : { kind: 'code', lang: ext ? ext.slice(1) : undefined }
}

/** Real path of `rel` when it is a file inside `root` (symlinks resolved); null otherwise. */
export function resolveInside(root: string, rel: string): string | null {
  if (!rel) return null
  try {
    const realRoot = realpathSync(root)
    const abs = realpathSync(resolve(realRoot, rel))
    return inside(realRoot, abs) && statSync(abs).isFile() ? abs : null
  } catch {
    return null
  }
}

/** Contents of an artifact; anything unreadable or outside the project reads as missing. */
export function readArtifact(root: string, rel: string): ArtifactContent {
  const abs = resolveInside(root, rel)
  return abs ? readContent(abs) : { kind: 'missing' }
}

export const isPdf = (path: string): boolean => extname(path).toLowerCase() === '.pdf'

/** text of a file as written (a UTF-16 mark is what PowerShell leaves); null for binary bytes */
function asText(bytes: Buffer): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.subarray(2).toString('utf16le')
  return bytes.subarray(0, 8192).includes(0) ? null : bytes.toString('utf8')
}

/** What the viewer shows for the file at `abs` (the caller decided it may be read). */
export function readContent(abs: string): ArtifactContent {
  try {
    const size = statSync(abs).size
    // media is streamed by brandy-art://, never read here: no size cap
    const media = mediaKindOf(abs)
    if (media) return { kind: media, size }
    if (isPdf(abs)) return { kind: 'pdf', size }
    if (size > MAX_ARTIFACT) return { kind: 'too-big', size }
    const { kind, lang } = artifactKind(abs)
    const text = asText(readFileSync(abs))
    if (text === null) return { kind: 'none', size }
    return lang ? { kind, text, lang } : { kind, text }
  } catch {
    // unreadable, or deleted between the check and the read
    return { kind: 'missing' }
  }
}

/** Content type with utf-8 for HTML/SVG, so pages without a <meta charset> keep their accents; null for anything else. */
export function textContentType(path: string): string | null {
  const { kind } = artifactKind(path)
  if (kind === 'html') return 'text/html; charset=utf-8'
  if (kind === 'svg') return 'image/svg+xml; charset=utf-8'
  return null
}

/** `brandy-art://p/<projectId>/<path>` → [projectId, relative path]; null when malformed. */
export function parseArtifactUrl(url: string): [string, string] | null {
  try {
    const u = new URL(url)
    if (u.protocol !== 'brandy-art:' || u.hostname !== 'p') return null
    const [, id, ...rest] = u.pathname.split('/')
    if (!id || !rest.length || !rest.join('')) return null
    return [decodeURIComponent(id), rest.map(decodeURIComponent).join('/')]
  } catch {
    return null
  }
}

/** `brandy-art://m/<projectId>/<threadId>/<id>`: media a thread cited outside the project, by id only. */
export function parseCitedUrl(url: string): [string, string, string] | null {
  try {
    const u = new URL(url)
    if (u.protocol !== 'brandy-art:' || u.hostname !== 'm') return null
    const parts = u.pathname.split('/').slice(1).map(decodeURIComponent)
    return parts.length === 3 && parts.every((p) => /^[^\\/]+$/.test(p)) ? [parts[0], parts[1], parts[2]] : null
  } catch {
    return null
  }
}

/** `?thumb=…` asks for the small preview instead of the file. */
export function wantsThumb(url: string): boolean {
  try {
    return new URL(url).searchParams.has('thumb')
  } catch {
    return false
  }
}

/** The file a brandy-art:// request may read: inside the project folder, or an id main itself listed. */
export function servedFile(
  url: string,
  rootOf: (projectId: string) => string | null | undefined,
  citedOf: (projectId: string, threadId: string, id: string) => string | null
): string | null {
  const cited = parseCitedUrl(url)
  if (cited) return citedOf(...cited)
  const target = parseArtifactUrl(url)
  const root = target && rootOf(target[0])
  return root ? resolveInside(root, target[1]) : null
}
