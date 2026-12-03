import { useSyncExternalStore } from 'react'
import type { MediaKind } from '../../shared/artifact-types.ts'
import type { ThreadFile } from './types'
import { galleryStep, makeGallery, type Gallery } from './viewer-gallery.ts'

/** What the artifact viewer shows: a project file, media from outside the project, or a diagram taken from an answer. */
export type ArtifactTarget =
  | { projectId: string; path: string; threadId?: string }
  /** a file or folder anywhere on this disk, by absolute path */
  | { disk: string }
  | { url: string; name: string; media: MediaKind }
  | { inline: 'mermaid'; code: string }

let current: ArtifactTarget | null = null
let gallery: Gallery | null = null
const subs = new Set<() => void>()
const notify = () => subs.forEach((f) => f())

/** `block`: the files of the message, summary or list the click came from, to walk through */
export function showArtifact(target: ArtifactTarget, block?: ArtifactTarget[]): void {
  current = target
  gallery = makeGallery(target, block)
  notify()
}

export function stepArtifact(delta: -1 | 1): void {
  const next = gallery && galleryStep(gallery, delta)
  if (!next) return
  gallery = next
  current = next.items[next.index]
  notify()
}

export function closeArtifact(): void {
  current = null
  gallery = null
  notify()
}

const subscribe = (f: () => void) => {
  subs.add(f)
  return () => subs.delete(f)
}

export const useArtifact = (): ArtifactTarget | null => useSyncExternalStore(subscribe, () => current)
export const useGallery = (): Gallery | null => useSyncExternalStore(subscribe, () => gallery)

/** `brandy-art://` URL of a project file, for the sandboxed iframe and Markdown images. */
export function artifactUrl(projectId: string, path: string): string {
  return `brandy-art://p/${encodeURIComponent(projectId)}/${path.split('/').map(encodeURIComponent).join('/')}`
}

/** Media a thread cited outside the project: main knows the file behind the id. */
export function citedUrl(projectId: string, threadId: string, id: string): string {
  return `brandy-art://m/${[projectId, threadId, id].map(encodeURIComponent).join('/')}`
}

/** The small preview of a media URL; `at` makes a rewritten file load again. */
export function thumbUrl(url: string, at: string): string {
  return `${url}?thumb=160&v=${encodeURIComponent(at)}`
}

/** Joins a relative `src` from a Markdown file to the file's folder; null for absolute or external sources. */
export function resolveRelative(fileDir: string, src: string): string | null {
  if (!src || /^[a-z][\w+.-]*:/i.test(src) || src.startsWith('/') || src.startsWith('#')) return null
  const parts = fileDir ? fileDir.split('/') : []
  for (const seg of src.split(/[?#]/)[0].split('/')) {
    if (seg === '..') {
      if (!parts.length) return null
      parts.pop()
    } else if (seg && seg !== '.') {
      try {
        parts.push(decodeURIComponent(seg))
      } catch {
        return null
      }
    }
  }
  return parts.join('/')
}

/** An image in a Markdown artifact: inside the project via brandy-art, web and data as they are, anything else blank. */
export function markdownImageSrc(projectId: string, fileDir: string, src: string): string {
  if (/^(https?:|data:)/i.test(src)) return src
  const rel = resolveRelative(fileDir, src)
  return rel ? artifactUrl(projectId, rel) : ''
}

/** A fenced block that no backtick run inside `text` can close early. */
export function fenced(text: string, lang = ''): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((m) => m.length))
  const fence = '`'.repeat(longest + 1)
  return `${fence}${lang}\n${text}\n${fence}`
}

/**
 * The files of one run, for the summary at `index` in `messages`: written after the
 * previous summary of the same thread and up to this one.
 */
export function filesForSummary(
  files: ThreadFile[],
  messages: { time: string; summaries?: { threadId?: string }[] }[],
  index: number,
  threadId: string
): ThreadFile[] {
  const until = Date.parse(messages[index]?.time ?? '') || Infinity
  let since = -Infinity
  for (let i = index - 1; i >= 0; i--) {
    if (messages[i].summaries?.some((s) => s.threadId === threadId)) {
      since = Date.parse(messages[i].time) || -Infinity
      break
    }
  }
  return files.filter((f) => {
    const at = Date.parse(f.at)
    return at > since && at <= until
  })
}
