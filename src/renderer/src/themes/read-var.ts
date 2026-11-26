import type { ReadVar } from './terminal-theme.ts'

/** The color in effect right now: the theme attribute is already on <html> when this runs. */
export const readVar: ReadVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
