// ANSI escapes of process output. Pure: the main keeps only the color codes, each screen decides how to show them.

// eslint-disable-next-line no-control-regex
const ESCAPE = /\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|[@-_])?/g
// eslint-disable-next-line no-control-regex
const SGR = /^\u001b\[[0-9;]*m$/

export const stripAnsi = (text: string): string => text.replace(ESCAPE, '')

/** drops cursor moves, titles and the like; color codes stay */
export const keepColors = (text: string): string => text.replace(ESCAPE, (e) => (SGR.test(e) ? e : ''))

/** cuts after `max` visible characters, never in the middle of a color code */
export function clipAnsi(text: string, max: number): string {
  let out = ''
  let left = max
  let from = 0
  for (const m of text.matchAll(ESCAPE)) {
    const piece = text.slice(from, m.index).slice(0, left)
    left -= piece.length
    out += piece
    if (left <= 0) return out
    out += m[0]
    from = m.index + m[0].length
  }
  return out + text.slice(from, from + left)
}

export interface AnsiStyle {
  /** one of the 16 terminal colors (0-7 normal, 8-15 bright); the theme decides what each looks like */
  fg?: number
  bg?: number
  bold?: boolean
  dim?: boolean
  italic?: boolean
  underline?: boolean
}
export interface AnsiSpan extends AnsiStyle { text: string }

/** 256-color and true color have no theme token: only the first 16 are honored, the rest use the default */
function extended(codes: number[], at: number): { color?: number; used: number } {
  if (codes[at + 1] === 5) return { color: codes[at + 2] < 16 ? codes[at + 2] : undefined, used: 2 }
  return { used: codes[at + 1] === 2 ? 4 : 0 }
}

function apply(style: AnsiStyle, codes: number[]): AnsiStyle {
  let s = { ...style }
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i]
    if (c === 0) s = {}
    else if (c === 1) s.bold = true
    else if (c === 2) s.dim = true
    else if (c === 3) s.italic = true
    else if (c === 4) s.underline = true
    else if (c === 22) s.bold = s.dim = undefined
    else if (c === 23) s.italic = undefined
    else if (c === 24) s.underline = undefined
    else if (c >= 30 && c <= 37) s.fg = c - 30
    else if (c >= 90 && c <= 97) s.fg = c - 82
    else if (c === 39) s.fg = undefined
    else if (c >= 40 && c <= 47) s.bg = c - 40
    else if (c >= 100 && c <= 107) s.bg = c - 92
    else if (c === 49) s.bg = undefined
    else if (c === 38 || c === 48) {
      const e = extended(codes, i)
      s[c === 38 ? 'fg' : 'bg'] = e.color
      i += e.used
    }
  }
  return s
}

/** the lines as styled pieces; a color left open carries into the next line, as in a terminal */
export function ansiLines(lines: string[]): AnsiSpan[][] {
  let style: AnsiStyle = {}
  return lines.map((line) => {
    const spans: AnsiSpan[] = []
    const push = (text: string): void => {
      if (text) spans.push({ ...style, text })
    }
    let from = 0
    for (const m of line.matchAll(ESCAPE)) {
      push(line.slice(from, m.index))
      from = m.index + m[0].length
      if (SGR.test(m[0])) style = apply(style, m[0].slice(2, -1).split(';').map(Number))
    }
    push(line.slice(from))
    return spans
  })
}
