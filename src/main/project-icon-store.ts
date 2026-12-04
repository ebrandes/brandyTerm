import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { ActionResult } from '../shared/api.ts'

/**
 * The picture the owner chose for a project ("Mudar ícone…" → "Imagem…"), copied into the app's
 * data as <dir>/<projectId>.<ext>: it survives the original moving or the project's folder changing.
 * At most one file per project; "Voltar ao automático" and removing the project delete it.
 */

/** a picked image bigger than this is refused */
export const IMAGE_MAX = 1024 * 1024

/** the types the picker offers (and the only ones copied) */
export const IMAGE_EXTENSIONS = ['png', 'svg', 'jpg', 'jpeg', 'webp', 'ico'] as const

/** project ids are uuids (or 'demo'); anything else never becomes a file name */
const SAFE_ID = /^[\w-]+$/

const no = (error: string): ActionResult => ({ ok: false, error })

/** every stored picture of the project (normally zero or one) */
function imageFiles(dir: string, projectId: string): string[] {
  if (!SAFE_ID.test(projectId)) return []
  const names = new Set(IMAGE_EXTENSIONS.map((e) => `${projectId}.${e}`))
  try {
    return readdirSync(dir).filter((n) => names.has(n)).map((n) => join(dir, n))
  } catch {
    return []
  }
}

/** the stored picture of the project, or null */
export function projectImageFile(dir: string, projectId: string): string | null {
  return imageFiles(dir, projectId)[0] ?? null
}

/** deletes the project's stored picture, if any */
export function deleteProjectImage(dir: string, projectId: string): void {
  for (const file of imageFiles(dir, projectId)) rmSync(file, { force: true })
}

/** copies `source` as the project's picture, replacing the previous one */
export function saveProjectImage(dir: string, projectId: string, source: string): ActionResult {
  if (!SAFE_ID.test(projectId)) return no('Projeto inválido.')
  const ext = extname(source).slice(1).toLowerCase()
  if (!(IMAGE_EXTENSIONS as readonly string[]).includes(ext)) return no('Use uma imagem PNG, SVG, JPG, WebP ou ICO.')
  let size: number
  try {
    const s = statSync(source)
    if (!s.isFile()) return no('Isso não é um arquivo de imagem.')
    size = s.size
  } catch {
    return no('Não deu para ler a imagem.')
  }
  if (size > IMAGE_MAX) return no('A imagem passa de 1 MB.')
  try {
    mkdirSync(dir, { recursive: true })
    deleteProjectImage(dir, projectId)
    copyFileSync(source, join(dir, `${projectId}.${ext}`))
  } catch {
    return no('Não deu para guardar a imagem.')
  }
  return { ok: true }
}
