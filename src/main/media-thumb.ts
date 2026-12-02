// Small previews of images and videos, made on request and kept in memory (never in the app's state).
import { nativeImage } from 'electron'
import { stat } from 'node:fs/promises'
import { mediaKindOf } from '../shared/media-kinds.ts'

const SIZE = 160
const MAX_CACHE = 200
/** the fallback decodes the whole image on the main process */
const MAX_DECODE = 20 * 1024 * 1024
/** an image this small can stand in for its own thumbnail */
export const MAX_AS_THUMB = 512 * 1024

const cache = new Map<string, Promise<Buffer | null>>()

async function make(path: string, bytes: number): Promise<Buffer | null> {
  // the system's own previews (Windows and macOS only; some formats have none)
  if (typeof nativeImage.createThumbnailFromPath === 'function') {
    try {
      const img = await nativeImage.createThumbnailFromPath(path, { width: SIZE, height: SIZE })
      if (!img.isEmpty()) return img.toPNG()
    } catch {
      // no preview from the system: try decoding below
    }
  }
  if (mediaKindOf(path) !== 'image' || bytes > MAX_DECODE) return null
  const img = nativeImage.createFromPath(path)
  if (img.isEmpty()) return null
  const { width, height } = img.getSize()
  const scale = Math.min(1, SIZE / Math.max(width, height))
  return img.resize({ width: Math.max(1, Math.round(width * scale)), quality: 'good' }).toPNG()
}

/** PNG thumbnail of an image or video; null when there is none (the strip shows an icon). */
export async function thumbnail(path: string): Promise<{ png: Buffer | null; size: number }> {
  const st = await stat(path)
  const key = `${path}\n${st.mtimeMs}\n${st.size}`
  let made = cache.get(key)
  if (made) cache.delete(key)
  else made = make(path, st.size).catch(() => null)
  cache.set(key, made)
  if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value!)
  return { png: await made, size: st.size }
}
