// Which files are media the app can show, by extension, and where a piece of text names them. Pure.
import type { MediaKind } from './artifact-types.ts'
import { extractPaths } from './path-detect.ts'

export const MEDIA_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4'
}

/** MIME type of a media file; null for anything else. */
export function mediaMime(path: string): string | null {
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase()
  return ext && Object.hasOwn(MEDIA_TYPES, ext) ? MEDIA_TYPES[ext] : null
}

export function mediaKindOf(path: string): MediaKind | null {
  const mime = mediaMime(path)
  return mime ? (mime.slice(0, mime.indexOf('/')) as MediaKind) : null
}

/** A plan step's identity: its stable wording, without the lap number the loop keeps in it. */
export const stepName = (x: { text: string; key?: string }): string => (x.key ?? x.text).replace(/\s*\(volta \d+(\/\d+)?\)/i, '')

const MAX_TEXT = 64 * 1024
const MAX_MENTIONS = 20
const EXT = Object.keys(MEDIA_TYPES).join('|')
const HAS_MEDIA = new RegExp(String.raw`\.(?:${EXT})(?![a-z0-9])`, 'i')
/** a quoted name may have spaces; a bare one ends at spaces, quotes and shell or list punctuation */
const TOKEN = new RegExp(
  [
    String.raw`"([^"\n]{1,300}?\.(?:${EXT}))"`,
    String.raw`'([^'\n]{1,300}?\.(?:${EXT}))'`,
    String.raw`([^\s"'${'`'}=<>|;,()\[\]{}*?]{1,300}\.(?:${EXT}))(?![\w\\/-]|\.\w)`
  ].join('|'),
  'gi'
)
/** web addresses, network shares, flags, shell variables and numbered patterns ("frame-%04d.png") */
const NOT_A_FILE = /^(?:[a-z][a-z0-9+.-]+:|[\\/]{2}|-)|\$|%\d*d/i

/**
 * The media files a text names: a message, a command or what a tool printed. Long texts are read
 * from both ends (a command's last lines usually say what it wrote). Whether they exist is main's call.
 */
export function mediaMentions(text: string): string[] {
  const part = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT / 2)}\n${text.slice(-MAX_TEXT / 2)}` : text
  if (!HAS_MEDIA.test(part)) return []
  const found = new Set<string>()
  const add = (path: string | undefined) => {
    if (path && found.size < MAX_MENTIONS && mediaKindOf(path) && !NOT_A_FILE.test(path)) found.add(path)
  }
  for (const m of part.matchAll(TOKEN)) add(m[1] ?? m[2] ?? m[3])
  // Markdown spans and links: percent-encoded targets and paths with spaces in backticks
  for (const path of extractPaths(part)) add(path)
  return [...found]
}
