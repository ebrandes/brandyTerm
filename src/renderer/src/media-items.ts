// The media of a thread as the strips show it, grouped by the plan step where it showed up. Pure.
import type { MediaKind } from '../../shared/artifact-types.ts'
import { mediaKindOf, stepName } from '../../shared/media-kinds.ts'
import type { Thread, Todo } from '../../shared/types.ts'
import { artifactUrl, citedUrl } from './artifacts.ts'
import { parseId } from './remote/route.ts'

export interface MediaItem {
  key: string
  name: string
  kind: MediaKind
  at: string
  step?: string
  url: string
  /** shown in the tooltip */
  where: string
  /** relative path of a file of the project folder; missing for media from outside it */
  path?: string
}

/** brandy-art:// only serves this machine's files: a paired machine's threads keep their file chips. */
export const showsMedia = (projectId: string): boolean => parseId(projectId).machineId === null

/** Every media of the thread, oldest first. */
export function threadMedia(projectId: string, t: Pick<Thread, 'id' | 'files' | 'cited'>): MediaItem[] {
  if (!showsMedia(projectId)) return []
  const items: MediaItem[] = []
  for (const f of t.files ?? []) {
    const kind = mediaKindOf(f.path)
    if (!kind || /(^|\/)node_modules\//.test(f.path)) continue
    const name = f.path.split('/').pop() || f.path
    items.push({ key: f.path, name, kind, at: f.at, step: f.step, url: artifactUrl(projectId, f.path), where: f.path, path: f.path })
  }
  for (const c of t.cited ?? [])
    items.push({ key: c.id, name: c.name, kind: c.kind, at: c.at, step: c.step, url: citedUrl(projectId, t.id, c.id), where: c.path })
  return items.sort((a, b) => a.at.localeCompare(b.at))
}

/** Media under each step of the plan on screen; `rest` is what belongs to none of them. */
export function groupMedia(items: MediaItem[], todos: Pick<Todo, 'text' | 'key'>[]): { steps: MediaItem[][]; rest: MediaItem[] } {
  const names = todos.map(stepName)
  const steps = todos.map((): MediaItem[] => [])
  const rest: MediaItem[] = []
  for (const item of items) {
    const at = item.step === undefined ? -1 : names.indexOf(item.step)
    ;(at < 0 ? rest : steps[at]).push(item)
  }
  return { steps, rest }
}

export const mediaCount = (n: number): string => (n === 1 ? '1 mídia' : `${n} mídias`)
