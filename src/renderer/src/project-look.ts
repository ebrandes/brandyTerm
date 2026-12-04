// What a project's tile shows: the owner's choice ("Mudar ícone…"), else the logo found in its folder,
// else initials. The automatic color is picked "at random" from the id, so it never changes between
// runs or on rename, and nothing has to be saved.
import { PROJECT_COLORS, PROJECT_ICONS, type ProjectIconName, type ProjectLookChoice } from '../../shared/project-look.ts'

export { PROJECT_COLORS, PROJECT_ICONS, type ProjectIconName, type ProjectLookChoice }

export interface ProjectLook {
  /** the old automatic icon; now only a stable pick, kept so the color stays the same */
  icon: ProjectIconName
  /** 1..PROJECT_COLORS */
  color: number
}

/** any fixed number works; changing it reshuffles every project */
const SEED = 0x811ca567

/** FNV-1a plus a final mix, so ids or names one character apart land far from each other */
function hash(text: string): number {
  let h = SEED
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

export function projectLook(seed: string): ProjectLook {
  const h = hash(seed)
  return { icon: PROJECT_ICONS[(h >>> 8) % PROJECT_ICONS.length]!, color: (h % PROJECT_COLORS) + 1 }
}

/** "vivo-p3" → "VP" (first letter of the first two words); "brandyTerm" → "Br"; blank → "?" */
export function initials(name: string): string {
  const words = name.split(/[\s\-_.]+/).filter(Boolean)
  if (!words.length) return '?'
  const first = [...words[0]!]
  if (words.length > 1) return (first[0]! + [...words[1]!][0]!).toUpperCase()
  return first[0]!.toUpperCase() + (first[1] ?? '').toLowerCase()
}

/** the part of a project the tile needs */
export interface LookSource {
  id: string
  name: string
  look?: ProjectLookChoice
  /** another machine's project: always initials (its logo is not here) */
  remote?: boolean
}

/** what the tile draws; an image comes from the main as a data URL */
export type TileLook =
  | { kind: 'initials'; text: string; color: number }
  | { kind: 'icon'; icon: ProjectIconName; color: number }
  | { kind: 'image'; color: number }

/** hasImage: the main returned an image for this project (its own picture or the folder's logo) */
export function tileLook(p: LookSource, hasImage: boolean): TileLook {
  const color = p.look?.color ?? projectLook(p.id).color
  if (p.remote) return { kind: 'initials', text: initials(p.name), color }
  const look = p.look
  if (look?.kind === 'set') return { kind: 'icon', icon: look.icon, color }
  if (look?.kind === 'initials') return { kind: 'initials', text: look.text || initials(p.name), color }
  if (hasImage && (!look || look.kind === 'logo' || look.kind === 'image')) return { kind: 'image', color }
  return { kind: 'initials', text: initials(p.name), color }
}

/** asking the main for an image is worth it only when one could be drawn */
export function wantsImage(p: Pick<LookSource, 'look' | 'remote'>): boolean {
  if (p.remote) return false
  return !p.look || p.look.kind === 'logo' || p.look.kind === 'image'
}
