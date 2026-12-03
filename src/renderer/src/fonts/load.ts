import type { Terminal } from '@xterm/xterm'

const FACES = ['12px OpenMono', 'bold 12px OpenMono']

/**
 * xterm measures its cell once, with whatever font is ready. If OpenMono is still
 * loading when a terminal opens, measure again as soon as it arrives.
 */
export function remeasureOnFont(term: Terminal, refit: () => void): void {
  if (FACES.every((face) => document.fonts.check(face))) return
  void Promise.all(FACES.map((face) => document.fonts.load(face))).then(() => {
    const family = term.options.fontFamily
    // xterm ignores an unchanged value, so it has to leave and come back
    term.options.fontFamily = 'monospace'
    term.options.fontFamily = family
    refit()
  }).catch(() => {}) // without the font the fallback stays, already measured
}
