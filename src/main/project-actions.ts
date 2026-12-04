import { randomUUID } from 'node:crypto'
import { basename } from 'node:path'
import type { ActionResult } from '../shared/api.ts'
import type { Project } from '../shared/types.ts'
import { LOOK_TEXT_MAX, PROJECT_COLORS, PROJECT_ICONS, type ProjectIconName, type ProjectLookChoice } from '../shared/project-look.ts'
import { busyReason } from '../shared/project-busy.ts'
import { deleteArchive } from './archive.ts'
import { resetSession } from './coordinator-memory.ts'
import { dropLastSeen } from './last-seen.ts'
import { zeroUsage } from './new-thread.ts'

export { busyReason, liveThreads } from '../shared/project-busy.ts'

/**
 * The sidebar's per-project actions, as pure state changes (no Electron, no engine), so
 * scripts/project-actions-check.ts can run them with node. project-actions-ipc.ts validates
 * the caller's input, finds the project and saves. None of these touches the project's folder.
 */

export const NAME_MAX = 80
const ok: ActionResult = { ok: true }
const no = (error: string): ActionResult => ({ ok: false, error })

/** a display name: trimmed, inner whitespace collapsed, at most NAME_MAX characters; null when empty or not text */
export function cleanName(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const s = v.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim()
  return s || null
}

/** a folder just added to the app; "Permitir tudo" starts on, and the owner can turn it off */
export function newProject(path: string): Project {
  return {
    id: randomUUID(),
    name: basename(path) || path,
    path,
    demo: false,
    allowAll: true,
    messages: [],
    threads: [],
    coordinator: { usage: zeroUsage() },
    busy: false,
    synthesized: [],
    processes: []
  }
}

/** renames only what the app shows; the folder keeps its name */
export function renameProject(p: Project, name: unknown): ActionResult {
  const clean = cleanName(name)
  if (!clean) return no('O nome não pode ficar vazio.')
  p.name = clean
  return ok
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

/** the owner's "Mudar ícone…" choice, rebuilt from known fields only; null when invalid */
export function cleanLook(v: unknown): ProjectLookChoice | null {
  if (!isObj(v)) return null
  const c = v.color
  if (c !== undefined && !(Number.isInteger(c) && (c as number) >= 1 && (c as number) <= PROJECT_COLORS)) return null
  const color = c === undefined ? {} : { color: c as number }
  if (v.kind === 'logo' || v.kind === 'image') return { kind: v.kind, ...color }
  if (v.kind === 'set') {
    const known = (PROJECT_ICONS as readonly unknown[]).includes(v.icon)
    return known ? { kind: 'set', icon: v.icon as ProjectIconName, ...color } : null
  }
  if (v.kind !== 'initials') return null
  if (v.text !== undefined && typeof v.text !== 'string') return null
  const text = [...(v.text ?? '').replace(/\s+/g, '')].slice(0, LOOK_TEXT_MAX).join('')
  return { kind: 'initials', ...(text ? { text } : {}), ...color }
}

/** sets (or, with undefined, clears) the tile's look; the stored picture is the IPC's business */
export function setProjectLook(p: Project, choice: unknown): ActionResult {
  if (choice === undefined || choice === null) {
    p.look = undefined
    return ok
  }
  const look = cleanLook(choice)
  if (!look) return no('Escolha de ícone inválida.')
  p.look = look
  return ok
}

/** "Permitir tudo" for the whole project: the owner's choice on this machine, never for the demo */
export function setProjectAllowAll(p: Project, on: boolean): ActionResult {
  if (p.demo) return no('O projeto de demonstração não aceita permitir tudo.')
  // false is stored: a missing value reads as on when the state is restored
  p.allowAll = on
  return ok
}

export function setProjectArchived(p: Project, archived: boolean, now = new Date()): ActionResult {
  if (archived) p.archivedAt ??= now.toISOString()
  else p.archivedAt = undefined
  return ok
}

/**
 * New coordinator session on the next message (the same switch the automatic rotation does).
 * Keeps .brandyterm/memoria.md, the threads and the visible chat; a note marks where it happened.
 */
export function clearCoordinatorContext(p: Project, note: Project['messages'][number]): ActionResult {
  const why = busyReason(p)
  if (why) return no(why)
  resetSession(p)
  p.messages.push(note)
  return ok
}

/** may the project leave the app now? (removal itself is the engine's, which also cancels runs) */
export function canRemove(p: Project): ActionResult {
  const why = busyReason(p)
  return why ? no(why) : ok
}

/**
 * What a removed project leaves in the app's own data: its archive file and its lastSeen entry.
 * Returns the lastSeen to save. Never looks at the project's folder.
 */
export function forgetProjectData(archiveDir: string, lastSeen: Record<string, string> | undefined, projectId: string): Record<string, string> {
  deleteArchive(archiveDir, projectId)
  return dropLastSeen(lastSeen, projectId)
}
