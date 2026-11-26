import type { ITheme } from '@xterm/xterm'

export type ReadVar = (name: string) => string

const ANSI = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'] as const

export function terminalTheme(read: ReadVar): ITheme {
  const theme: ITheme = {
    background: read('--term-bg'),
    foreground: read('--term-fg'),
    cursor: read('--term-cursor'),
    selectionBackground: read('--term-selection'),
  }
  for (const color of ANSI) {
    const bright = `bright${color[0].toUpperCase()}${color.slice(1)}` as `bright${Capitalize<typeof color>}`
    theme[color] = read(`--ansi-${color}`)
    theme[bright] = read(`--ansi-bright-${color}`)
  }
  return theme
}
