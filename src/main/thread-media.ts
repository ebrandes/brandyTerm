// The media a thread produced or named: listing it with the plan step it showed up in, and the allow-list
// brandy-art:// serves from. Pure: no Electron here.
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { mediaKindOf, stepName } from '../shared/media-kinds.ts'
import type { CitedMedia } from '../shared/artifact-types.ts'
import type { Project, Thread } from '../shared/types.ts'
import { addThreadFile } from './artifact-files.ts'
import { SKIP } from './artifact-media.ts'
import { projectDirName } from './attachment-scope.ts'
import { cleanPath } from './file-links.ts'
import { inside } from './paths.ts'

/** most media kept per thread outside the project folder, and how many of those may be saved tool images */
export const MAX_CITED = 30
export const MAX_IMAGES = 20
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024
/** file systems round modification times */
const SLACK_MS = 2000
const IMAGE_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }

/** the app's data folder; until it is known, nothing outside a project folder is listed or served */
let userData: string | null = null
export function configureThreadMedia(dir: string | null): void {
  userData = dir
}

const savedDir = (data: string, projectId: string, threadId: string) =>
  join(data, 'attachments', projectDirName(projectId), 'thread-media', threadId.replace(/[^\w-]/g, '_'))

const realOr = (p: string): string => {
  try {
    return realpathSync(p)
  } catch {
    return resolve(p)
  }
}

/** A media file that exists: its real path (links followed, never a network share) and when it changed. */
function mediaFile(abs: string): { real: string; mtime: number } | null {
  try {
    const real = realpathSync(abs)
    const st = statSync(real)
    return !/^[\\/]{2}/.test(real) && st.isFile() && mediaKindOf(abs) && mediaKindOf(real) ? { real, mtime: st.mtimeMs } : null
  } catch {
    return null
  }
}

/** The plan step in progress, by its stable name. */
export function stepOf(t: Thread): string | undefined {
  const cur = t.todos?.find((x) => x.status === 'in_progress')
  return cur ? stepName(cur) : undefined
}

/** Lists a media file of the project folder; false when it is already listed as it is now. */
function addInside(t: Thread, realRoot: string, hit: { real: string; mtime: number }, at: string, step: string | undefined): boolean {
  const rel = relative(realRoot, hit.real).split(sep).join('/')
  if (rel.split('/').some((part) => SKIP.has(part))) return false
  const prior = t.files?.find((f) => f.path === rel)
  if (prior && hit.mtime <= Date.parse(prior.at) + SLACK_MS) return false
  t.files = addThreadFile(t.files ?? [], realRoot, hit.real, 'write', at, step)
  return true
}

/** Media a folder scan found; true when the list changed. */
export function addScanned(t: Thread, root: string, paths: string[], at: string, step?: string): boolean {
  const realRoot = realOr(root)
  let changed = false
  for (const path of paths) {
    const hit = mediaFile(path)
    if (hit && inside(realRoot, hit.real)) changed = addInside(t, realRoot, hit, at, step) || changed
  }
  return changed
}

/** Git Bash writes C:\ as /c/ */
const fromShell = (raw: string) => (process.platform === 'win32' ? raw.replace(/^\/([a-z])\//i, '$1:/') : raw)

/**
 * A media path the thread named (relative ones start at the project folder). Inside the project it joins the
 * thread's files, outside it joins `cited`. With `since`, only a file changed after it counts: what a
 * command or a tool prints lists old files too, and those the thread did not produce.
 */
export function addCited(t: Thread, root: string, raw: string, at: string, since?: number): boolean {
  const clean = cleanPath(fromShell(raw))
  if (!clean) return false
  const hit = mediaFile(isAbsolute(clean) ? clean : resolve(root, clean))
  if (!hit || (since !== undefined && hit.mtime < since - SLACK_MS)) return false
  const realRoot = realOr(root)
  if (inside(realRoot, hit.real)) return addInside(t, realRoot, hit, at, stepOf(t))
  // the app's own data (state, attachments, accounts) is never listed
  if (!userData || inside(realOr(userData), hit.real)) return false
  const prior = t.cited?.find((c) => c.path === hit.real)
  if (prior) {
    if (hit.mtime <= Date.parse(prior.at) + SLACK_MS) return false
    t.cited = [...t.cited!.filter((c) => c !== prior), { ...prior, at }]
    return true
  }
  keep(t, entry(hit.real, basename(hit.real), at, stepOf(t)))
  return true
}

const entry = (path: string, name: string, at: string, step?: string): CitedMedia => ({
  id: randomUUID(),
  path,
  name,
  kind: mediaKindOf(path)!,
  at,
  ...(step ? { step } : {})
})

const isSaved = (c: CitedMedia) => /[\\/]thread-media[\\/][\w-]+[\\/]tool-[0-9a-f]{16}\.\w+$/.test(c.path)

/** Adds to `cited` within its limits; a saved image that drops out is deleted. */
function keep(t: Thread, added: CitedMedia): void {
  const next = [...(t.cited ?? []), added]
  const drop = (c: CitedMedia) => {
    next.splice(next.indexOf(c), 1)
    if (userData && isSaved(c) && inside(realOr(userData), c.path)) rmSync(c.path, { force: true })
  }
  if (next.filter(isSaved).length > MAX_IMAGES) drop(next.find(isSaved)!)
  while (next.length > MAX_CITED) drop(next[0])
  t.cited = next
}

/** An image a tool returned (base64): saved in the project's attachments folder, which goes away with it. */
export function addImage(p: Project, t: Thread, mime: string, data: string, at: string): boolean {
  const ext = Object.hasOwn(IMAGE_EXT, mime) ? IMAGE_EXT[mime] : null
  if (!userData || !ext || !data || data.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4) return false
  const bytes = Buffer.from(data, 'base64')
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) return false
  const name = `tool-${createHash('sha1').update(bytes).digest('hex').slice(0, 16)}.${ext}`
  if (t.cited?.some((c) => basename(c.path) === name)) return false
  try {
    const dir = savedDir(userData, p.id, t.id)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, name), bytes)
    const n = (t.cited?.filter(isSaved).length ?? 0) + 1
    keep(t, entry(realpathSync(join(dir, name)), `imagem de ferramenta ${n}.${ext}`, at, stepOf(t)))
    return true
  } catch {
    // a full disk or a locked folder: the thread goes on without the preview
    return false
  }
}

/**
 * The file behind a cited id, checked again on every request: it must still be the same real file (a link
 * swapped in later leads nowhere), still media, and outside the app's data except this thread's saved images.
 */
export function resolveCited(projectId: string, t: Thread | undefined, id: string): string | null {
  const found = t?.cited?.find((c) => c.id === id)
  if (!userData || !t || !found) return null
  const hit = mediaFile(found.path)
  if (!hit || hit.real !== found.path) return null
  if (inside(realOr(userData), hit.real) && !inside(realOr(savedDir(userData, projectId, t.id)), hit.real)) return null
  return hit.real
}
