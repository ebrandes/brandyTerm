// Paths named in chat messages: what the main process answers about them, and what the renderer may ask. Pure.

import type { FilePreview } from './file-preview.ts'

/** a cited path that exists on this machine's disk */
export interface ResolvedPath {
  /** absolute, with symbolic links followed */
  path: string
  kind: 'file' | 'dir'
  /** relative to the project folder, "/" separated; absent when it lives outside it */
  rel?: string
  /** the default app may open it (documents, media and plain folders; never programs or scripts) */
  canOpen: boolean
  /** lives on another machine: viewed from there, never opened here */
  remote?: RemoteTarget
}

export interface RemoteTarget {
  /** which machine; filled by the window that asked */
  machineId?: string
  /** outside the allowed folders: viewing it asks for a grant first */
  needsGrant?: boolean
  /** never sent to another machine, and why (told from the path alone: the disk is not looked at) */
  blocked?: string
}

/** "project id" of a place without a project folder: only absolute and home paths resolve there */
export const NO_PROJECT = '-'

export interface FileLinksApi {
  /** reads a file (or folder) for the in-app viewer; null when nothing is there */
  preview(path: string): Promise<FilePreview | null>
  /** one answer per path, in order; null when nothing is there. Earlier paths help resolve later relative ones */
  resolve(a: { projectId: string; paths: string[] }): Promise<(ResolvedPath | null)[]>
  open(path: string): Promise<{ ok: boolean; error?: string }>
  /** shows the item selected in Finder / Explorer */
  reveal(path: string): Promise<{ ok: boolean; error?: string }>
}
