// The icon and color of each project: picked "at random" from its id, so they never change between
// runs or on rename, and nothing has to be saved.

/** changing this list (or its order) reshuffles the icon of existing projects */
export const PROJECT_ICONS = [
  'anchor', 'bird', 'book', 'camera', 'cat', 'cloud', 'coffee', 'compass',
  'crown', 'feather', 'fish', 'flame', 'gem', 'globe', 'heart', 'leaf',
  'moon', 'mountain', 'music', 'palette', 'puzzle', 'rocket', 'star', 'zap'
] as const

export type ProjectIconName = (typeof PROJECT_ICONS)[number]

/** how many --proj-N variables themes/project-colors.css defines */
export const PROJECT_COLORS = 8

export interface ProjectLook {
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
