// Why a path cited in a thread can never be viewed from another machine, told from its text alone:
// no disk access, so the answer says nothing about what exists there. Pure.
import { isAbsolute, join } from 'node:path'
import { viewKind } from '../../shared/remote/view.ts'
import { inside } from '../paths.ts'
import { mimeOf } from './mime.ts'

export const SYSTEM_FOLDER = 'Pasta de sistema: não é enviada para outra máquina'
export const DOT_FOLDER = 'Nome começa com ponto (oculto): não é enviado para outra máquina'
export const UNSHOWN_TYPE = 'A prévia remota ainda não mostra este tipo de arquivo'

/** home folders that hold other programs' data (browser profiles, keychains, temporary files) */
const HOME_DATA = ['AppData', 'Library']

const dotted = (path: string): boolean => path.split(/[\\/]/).some(c => c.startsWith('.') && c !== '..')

/**
 * The reason, or null when the path may be viewable. `rel` is the part below an allowed folder when the path
 * lies in one (that folder's own name may start with a dot); otherwise the whole path is judged.
 */
export function refusal(clean: string, home: string, rel?: string): string | null {
  if (isAbsolute(clean) && HOME_DATA.some(name => inside(join(home, name), clean))) return SYSTEM_FOLDER
  if (dotted(rel ?? clean)) return DOT_FOLDER
  if (viewKind(mimeOf(clean)) === 'other') return UNSHOWN_TYPE
  return null
}
