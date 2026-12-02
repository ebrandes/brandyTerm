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

/** The path a code span or link target names (line suffix dropped), or null when it cannot be one. */
export function pathCandidate(raw: string): string | null {
  const s = raw.trim().replace(LINE_SUFFIX, '')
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
  if (!path || !SLASH.test(path)) return null
  return EXTENSION.test(path) || /^(?:\/|~\/|[a-z]:[\\/])/i.test(path) ? path : null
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
  let decoded = href
  try {
    decoded = decodeURIComponent(href)
  } catch {
    // a lone "%": the text is the path as written
  }
  return pathCandidate(decoded)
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
