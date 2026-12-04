// What a project's rail tile shows. Shared: the main validates the owner's choice, the renderer draws it.

/** the "Ícone da lista" options; also the old automatic icons, so the names stay stable */
export const PROJECT_ICONS = [
  'anchor', 'bird', 'book', 'camera', 'cat', 'cloud', 'coffee', 'compass',
  'crown', 'feather', 'fish', 'flame', 'gem', 'globe', 'heart', 'leaf',
  'moon', 'mountain', 'music', 'palette', 'puzzle', 'rocket', 'star', 'zap'
] as const

export type ProjectIconName = (typeof PROJECT_ICONS)[number]

/** how many --proj-N variables themes/project-colors.css defines */
export const PROJECT_COLORS = 8

/** at most this many characters in custom initials */
export const LOOK_TEXT_MAX = 2

/**
 * The owner's "Mudar ícone…" choice; a project without one is automatic (folder logo, else initials).
 * color: 1..PROJECT_COLORS, missing = the project's automatic color.
 */
export type ProjectLookChoice =
  | { kind: 'initials'; text?: string; color?: number }
  | { kind: 'logo'; color?: number }
  | { kind: 'image'; color?: number }
  | { kind: 'set'; icon: ProjectIconName; color?: number }
