import { join } from 'node:path'
import { app, BrowserWindow, dialog, type WebContents } from 'electron'
import type { ActionResult, PickIconResult } from '../shared/api.ts'
import type { Project } from '../shared/types.ts'
import type { Registry } from './rpc/registry.ts'
import { ruleOf } from './rpc/channels.ts'
import { cleanLook, setProjectLook } from './project-actions.ts'
import { findLogo, iconDataUrl, logoCache } from './project-logo.ts'
import { IMAGE_EXTENSIONS, IMAGE_MAX, deleteProjectImage, projectImageFile, saveProjectImage } from './project-icon-store.ts'

/**
 * "Mudar ícone…" on this machine: the owner's choice, the picture they pick, and the image a tile
 * shows (their picture or the folder's logo) as a data URL, so the renderer never reads the disk.
 * Every channel is the owner's: another machine shows this project with initials.
 */

/** the owner's pictures, one per project, in the app's own data */
export const projectIconsDir = (): string => join(app.getPath('userData'), 'project-icons')

const MISSING: ActionResult = { ok: false, error: 'Projeto não encontrado.' }
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

export interface IconIpcDeps {
  registry: Registry
  find: (id: unknown) => Project | undefined
  saved: (r: ActionResult) => ActionResult
}

export function registerProjectIconIpc({ registry, find, saved }: IconIpcDeps): void {
  const images = logoCache()

  registry.add('project:look', (a: unknown): ActionResult => {
    const p = isObj(a) ? find(a.projectId) : undefined
    if (!p) return MISSING
    const choice = (a as { look?: unknown }).look
    const dir = projectIconsDir()
    if (cleanLook(choice)?.kind === 'image' && !projectImageFile(dir, p.id)) return { ok: false, error: 'Escolha uma imagem primeiro.' }
    const r = setProjectLook(p, choice)
    // the picture lives only while it is the choice: automatic or any other kind deletes it
    if (r.ok && p.look?.kind !== 'image') deleteProjectImage(dir, p.id)
    return saved(r)
  }, ruleOf('project:look'))

  registry.add('project:pickIcon', async (a: unknown, ctx): Promise<PickIconResult> => {
    const p = isObj(a) ? find(a.projectId) : undefined
    if (!p) return MISSING
    const opts = {
      title: `Imagem para ${p.name}`,
      properties: ['openFile' as const],
      filters: [{ name: 'Imagens', extensions: [...IMAGE_EXTENSIONS] }]
    }
    const own = ctx.sender ? BrowserWindow.fromWebContents(ctx.sender as WebContents) : null
    const win = own ?? BrowserWindow.getFocusedWindow()
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    const file = res.filePaths[0]
    if (res.canceled || !file) return { ok: false, canceled: true }
    const copied = saveProjectImage(projectIconsDir(), p.id, file)
    if (!copied.ok) return copied
    const color = (a as { color?: unknown }).color ?? p.look?.color
    return saved(setProjectLook(p, { kind: 'image', ...(color === undefined ? {} : { color }) }))
  }, ruleOf('project:pickIcon'))

  registry.add('project:iconImage', (a: unknown): string | null => {
    const p = isObj(a) ? find(a.projectId) : find(a)
    if (!p) return null
    const logo = () => (p.path ? findLogo(p.path) : null)
    const fromLogo = () => {
      const file = logo()
      return file ? images.get(file) : null
    }
    if (isObj(a) && a.source === 'logo') return fromLogo()
    if (p.look?.kind === 'image') {
      const file = projectImageFile(projectIconsDir(), p.id)
      return file ? images.get(file, (f) => iconDataUrl(f, IMAGE_MAX)) : null
    }
    return !p.look || p.look.kind === 'logo' ? fromLogo() : null
  }, ruleOf('project:iconImage'))
}
