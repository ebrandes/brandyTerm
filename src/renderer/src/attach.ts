import type { Attachment } from './types'
import { api } from './api'

export { filesOf, toPending } from './dropped-files.ts'

/** A file waiting in the composer; uploaded to the main process when the message is sent. */
export interface PendingFile {
  key: string
  name: string
  mime: string
  image: boolean
  blob: Blob
  /** object URL of `blob`, for the thumbnail */
  url: string
  /** the image before marks, so the marks can be edited again */
  original?: Blob
  marks?: Mark[]
}

export type Tool = 'pen' | 'rect' | 'arrow' | 'pin'
export type Mark =
  | { tool: 'pen'; color: string; points: [number, number][] }
  | { tool: 'rect' | 'arrow'; color: string; a: [number, number]; b: [number, number] }
  | { tool: 'pin'; color: string; at: [number, number]; n: number }

export function attachmentUrl(path: string): string {
  return `brandy-att://file/${encodeURIComponent(path)}`
}

export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export function release(items: PendingFile[]): void {
  for (const i of items) URL.revokeObjectURL(i.url)
}

export async function upload(projectId: string, items: PendingFile[]): Promise<Attachment[]> {
  return Promise.all(
    items.map(async (i) =>
      api.saveAttachment({
        projectId,
        name: i.name,
        mime: i.mime,
        data: new Uint8Array(await i.blob.arrayBuffer()),
        marked: !!i.marks?.length
      })
    )
  )
}
