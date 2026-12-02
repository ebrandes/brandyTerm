// Viewing a file of another machine without copying it: what the two sides say to each other. Pure.

/** the most one view:read returns */
export const VIEW_CHUNK = 512 * 1024

/** what a file may be read from: a visible project, or a folder its owner granted to the asking device */
export type ViewRoot = { projectId: string } | { grantId: string }

export type ViewKind = 'video' | 'audio' | 'image' | 'page' | 'other'

export interface ViewFile { root: ViewRoot; rel: string; size: number; mime: string; kind: ViewKind }

/** view:locate: the file, or the folder that must be granted before anything is looked at */
export type ViewLocation = ViewFile | { needsGrant: string }

export interface ViewStat { size: number; mime: string; mtime: number }

export interface ViewChunk { data: Uint8Array; size: number; mime: string }

/** a granted folder, as the owner machine lists it */
export interface ViewGrantInfo { id: string; dir: string; deviceId: string; deviceName: string; at: string }

/** the address of a file below the base address of its folder */
export const viewUrl = (base: string, rel: string): string => base + rel.split('/').map(encodeURIComponent).join('/')

export function viewKind(mime: string): ViewKind {
  if (mime === 'text/html') return 'page'
  const top = mime.slice(0, mime.indexOf('/'))
  return top === 'video' || top === 'audio' || top === 'image' ? top : 'other'
}

export function isViewRoot(v: unknown): v is ViewRoot {
  if (typeof v !== 'object' || v === null) return false
  const { projectId, grantId } = v as { projectId?: unknown; grantId?: unknown }
  return (typeof projectId === 'string' && grantId === undefined) || (typeof grantId === 'string' && projectId === undefined)
}
