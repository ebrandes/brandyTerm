// Which pieces of a message look like file paths or web links. Pure; whether a path exists is the main process's call.

const MAX_PATH = 1024
export const MAX_PATHS = 100

const LINE_SUFFIX = /(?::\d+(?::\d+)?|#L\d+(?:-L?\d+)?)$/
const SCHEME = /^[a-z][a-z0-9+.-]+:/i
const FORBIDDEN = /[\x00-\x1f*?<>|"]|\$\{|…/
const EXTENSION = /\.[a-z][a-z0-9]{0,7}$/i
const SLASH = /[\\/]/
/** a network share: resolving it would reach another machine */
const SHARE = /^[\\/]{2}/
const WEB = /^https?:\/\/[^\s/?#]+[^\s]*$/i

export const isWebLink = (s: string): boolean => WEB.test(s)

const FILE_URL = /^file:\/\/\//i
const ABSOLUTE = /^(?:\/|~\/|[a-z]:[\\/])/i

/** a lone "%" is not an escape: the text is the path as written */
function decoded(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** The local path a "file:///" url names; null for anything else, network shares included. */
export function fileUrlPath(s: string): string | null {
  if (!FILE_URL.test(s)) return null
  const path = decoded(s.slice('file://'.length)).replace(/^\/(?=[a-z]:)/i, '')
  return SHARE.test(path) ? null : path
}

/** The path a code span or link target names (line suffix dropped), or null when it cannot be one. */
export function pathCandidate(raw: string): string | null {
  const written = raw.trim().replace(LINE_SUFFIX, '')
  const s = fileUrlPath(written) ?? written
  if (!s || s.length > MAX_PATH || s.startsWith('-')) return null
  if (SCHEME.test(s) || SHARE.test(s) || FORBIDDEN.test(s)) return null
  const segments = s.split(SLASH)
  if (segments.includes('...')) return null
  if (!SLASH.test(s)) return EXTENSION.test(s) ? s : null
  if (!segments.some(Boolean)) return null
  // "/graphify" is a slash command, not a folder at the disk's root
  if (s.startsWith('/') && segments.filter(Boolean).length < 2 && !EXTENSION.test(s)) return null
  return s
}

export type Piece = string | { raw: string; path: string }

const LEAD = /^[([{"'“‘*]+/
const TRAIL = /[)\]}"'”’*.,;:!?]+$/

/** In prose only the unmistakable counts: a folder separator plus a file extension, or an absolute path. */
function plainPath(token: string): string | null {
  const path = pathCandidate(token)
  return path && surePath(path) ? path : null
}

/** Unmistakably a path (so, when nothing is there, it is a missing file and not just a word). */
export function surePath(path: string): boolean {
  return SLASH.test(path) && (EXTENSION.test(path) || ABSOLUTE.test(path))
}

/** Prose cut around the paths in it; null when it has none. */
export function splitPlainPaths(text: string): Piece[] | null {
  const pieces: Piece[] = []
  let pending = ''
  for (const word of text.split(/(\s+)/)) {
    const lead = LEAD.exec(word)?.[0] ?? ''
    const raw = word.slice(lead.length).replace(TRAIL, '')
    const path = plainPath(raw)
    if (!path) {
      pending += word
      continue
    }
    if (pending + lead) pieces.push(pending + lead)
    pieces.push({ raw, path })
    pending = word.slice(lead.length + raw.length)
  }
  if (!pieces.length) return null
  if (pending) pieces.push(pending)
  return pieces
}

/** A Markdown link's target as a path (react-markdown percent-encodes it). */
export function hrefPath(href: string): string | null {
  if (href.startsWith('#')) return null
  // a file url is decoded once, by pathCandidate
  return pathCandidate(FILE_URL.test(href) ? href : decoded(href))
}

/** href of a Markdown link that only means something as a local file ("file:", "C:\…"): never to be navigated to */
export const isDiskHref = (href: string): boolean => /^(?:file:|[a-z](?::|%3a))/i.test(href)

/** `source`: what was written around `raw` (backticks, link syntax), shown when nothing gets linked */
export type TextPiece = string | { raw: string; path: string; code?: true; source?: string }

const MARKED = /(`+)((?:(?!\1)[^\n])+)\1|\[([^\]\n]*)\]\(\s*<?([^)>\n]+?)>?(?:\s+"[^"\n]*")?\s*\)/g

/** Plain text (no Markdown rendering) cut around the paths in it: backtick spans, Markdown links and prose. */
export function pathPieces(text: string): TextPiece[] {
  const pieces: TextPiece[] = []
  let pending = ''
  let at = 0
  const prose = (chunk: string) => {
    for (const piece of splitPlainPaths(chunk) ?? [chunk]) {
      if (typeof piece === 'string') pending += piece
      else push(piece)
    }
  }
  const push = (piece: TextPiece) => {
    if (pending) pieces.push(pending)
    pending = ''
    pieces.push(piece)
  }
  for (const m of text.matchAll(MARKED)) {
    const [whole, , code, label, href] = m
    prose(text.slice(at, m.index))
    at = m.index + whole.length
    const path = code !== undefined ? pathCandidate(code) : hrefPath(href)
    if (!path) pending += whole
    else if (code !== undefined) push({ raw: code, path, code: true, source: whole })
    else push({ raw: label || href, path, source: whole })
  }
  prose(text.slice(at))
  if (pending) pieces.push(pending)
  return pieces
}

const FENCED = /^[ \t]*(`{3,}|~{3,})[^\n]*(?:\n|$)[\s\S]*?(?:^[ \t]*\1[`~]*[ \t]*$|(?![\s\S]))/gm
const SPAN = /(`+)((?:(?!\1)[^\n])+)\1|\]\(\s*<?([^)>\n]+?)>?(?:\s+"[^"\n]*")?\s*\)|([^`\s\]]+)/g

/** Every path a message names, in order of citation (a folder cited earlier helps resolve the later ones). */
export function extractPaths(markdown: string): string[] {
  const found = new Set<string>()
  for (const [, , code, href, word] of markdown.replace(FENCED, '').matchAll(SPAN)) {
    if (code !== undefined) add(pathCandidate(code))
    else if (href !== undefined) add(hrefPath(href))
    else for (const piece of splitPlainPaths(word) ?? []) if (typeof piece !== 'string') add(piece.path)
  }
  function add(path: string | null): void {
    if (path && found.size < MAX_PATHS) found.add(path)
  }
  return [...found]
}
