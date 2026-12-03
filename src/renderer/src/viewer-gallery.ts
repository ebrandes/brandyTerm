// The files of the block a preview was opened from: previous, next, "n de m". Pure.
import type { ArtifactTarget } from './artifacts.ts'

export interface Gallery {
  items: ArtifactTarget[]
  index: number
}

export function targetKey(t: ArtifactTarget): string {
  if ('disk' in t) return t.disk
  if ('path' in t) return `${t.projectId}\n${t.path}`
  return 'url' in t ? t.url : t.code
}

/** null when there is nothing to walk through */
export function makeGallery(current: ArtifactTarget, block: ArtifactTarget[] = []): Gallery | null {
  const items = [...new Map(block.map((t) => [targetKey(t), t])).values()]
  const index = items.findIndex((t) => targetKey(t) === targetKey(current))
  return items.length > 1 && index >= 0 ? { items, index } : null
}

/** null past either end */
export function galleryStep(g: Gallery, delta: -1 | 1): Gallery | null {
  const index = g.index + delta
  return index >= 0 && index < g.items.length ? { items: g.items, index } : null
}

export const galleryLabel = (g: Gallery): string => `${g.index + 1} de ${g.items.length}`
