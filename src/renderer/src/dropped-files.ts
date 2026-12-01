// Files that reach the composer by drop, paste or the picker, and what happens to a drag outside it.
import type { PendingFile } from './attach.ts'

const IMAGE = /^image\/(png|jpeg|gif|webp)$/
/** the API rejects images above ~8000px and resizes anything over ~1568px; 2000 keeps detail and size sane */
const MAX_SIDE = 2000

let seq = 0

async function shrink(file: File): Promise<Blob> {
  if (file.type === 'image/gif') return file
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
  if (scale === 1 && file.size < 3.5 * 1024 * 1024) {
    bmp.close()
    return file
  }
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  const type = file.type === 'image/png' && file.size < 6 * 1024 * 1024 ? 'image/png' : 'image/jpeg'
  return new Promise((resolve) => c.toBlob((b) => resolve(b ?? file), type, 0.9))
}

/** Turns pasted/dropped/picked files into composer items; large images are scaled down first. */
export async function toPending(files: File[]): Promise<PendingFile[]> {
  const out: PendingFile[] = []
  for (const f of files) {
    const image = IMAGE.test(f.type)
    const blob = image ? await shrink(f).catch(() => f) : f
    const name = f.name || (image ? `imagem-colada.${blob.type.split('/')[1] ?? 'png'}` : 'arquivo')
    out.push({ key: `f${++seq}`, name, mime: blob.type || f.type, image, blob, url: URL.createObjectURL(blob) })
  }
  return out
}

/** Files from a paste or drop, if any (text pastes are left to the input). Folders have no bytes to attach. */
export function filesOf(data: DataTransfer | null): File[] {
  if (!data) return []
  // only readable while the event is being handled
  const items = [...data.items].filter((i) => i.kind === 'file')
  if (!items.length) return [...data.files]
  return items.filter((i) => !i.webkitGetAsEntry?.()?.isDirectory).flatMap((i) => i.getAsFile() ?? [])
}

export function isFileDrag(data: DataTransfer | null): boolean {
  return !!data && [...data.types].includes('Files')
}

/** A dragleave also fires when the pointer goes from one child to another; only leaving the zone counts. */
export function leftDropZone(zone: Node, to: Node | null): boolean {
  return !to || !zone.contains(to)
}

/**
 * Outside a drop zone a file must do nothing: the browser default opens it in place of the app.
 * A zone that took the drag has already called preventDefault by the time it gets here.
 */
export function guardWindowDrops(target: EventTarget): () => void {
  const over = (e: Event) => {
    const data = (e as DragEvent).dataTransfer
    if (e.defaultPrevented || !isFileDrag(data)) return
    e.preventDefault()
    data!.dropEffect = 'none'
  }
  const drop = (e: Event) => {
    if (isFileDrag((e as DragEvent).dataTransfer)) e.preventDefault()
  }
  const events = [['dragenter', over], ['dragover', over], ['drop', drop]] as const
  for (const [type, fn] of events) target.addEventListener(type, fn)
  return () => {
    for (const [type, fn] of events) target.removeEventListener(type, fn)
  }
}
