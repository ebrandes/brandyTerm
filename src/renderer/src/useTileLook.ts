// The look of a project tile, with the picture the main sent (cached per project and look).
import { useEffect, useSyncExternalStore } from 'react'
import type { Project } from './types'
import { api } from './api'
import { createImageCache } from './project-image-cache'
import { tileLook, wantsImage, type TileLook } from './project-look'

/** one cache for the whole window: the rail, the picker and anything else showing a project icon */
export const projectImages = createImageCache((id) => api.projectIconImage(id))

export type IconProject = Pick<Project, 'id' | 'name' | 'path' | 'look' | 'machine'>

export function useTileLook(p: IconProject): { look: TileLook; url: string | null } {
  const src = { id: p.id, name: p.name, look: p.look, remote: !!p.machine?.remote }
  const want = wantsImage(src)
  const key = `${JSON.stringify(p.look ?? null)}|${p.path ?? ''}`
  useEffect(() => {
    if (want) projectImages.ensure(p.id, key)
  }, [p.id, key, want])
  const url = useSyncExternalStore(projectImages.subscribe, () => (want ? projectImages.peek(p.id, key) : null))
  return { look: tileLook(src, !!url), url }
}
