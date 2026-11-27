// Which projects never leave this machine: the ones the user hid, and any whose folder reaches ~/notas/Vivo.
import { homedir } from 'node:os'
import type { Project } from '../../shared/types.ts'
import { follow, lost, reacher } from '../adapters/antigravity-vivo.ts'

/** Build once per call being decided: it looks at the disk. */
export function hiddenFromRemote(home: string = homedir()): (p: Project) => boolean {
  // where Vivo is cannot be told: no folder is known to be safe
  const unknown = !!lost(home)
  let reaches: ((path: string) => boolean) | undefined
  return p => {
    if (p.remoteHidden) return true
    if (!p.path) return false
    if (unknown) return true
    reaches ??= reacher(home)
    const real = follow(p.path)
    return real === undefined || reaches(p.path) || reaches(real)
  }
}
