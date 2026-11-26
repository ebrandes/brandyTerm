import type { MermaidConfig } from 'mermaid'
import { themeOf, type ThemeId } from '../../../shared/themes.ts'
import type { ReadVar } from './terminal-theme.ts'

/** A new object every time: mermaid.initialize writes into the one it receives. */
export function mermaidConfig(id: ThemeId, read: ReadVar): MermaidConfig {
  // strict: no click handlers or HTML labels; the SVG is sanitized before it is returned
  // suppressErrorRendering: a parse error would otherwise leave mermaid's error diagram in <body>
  const base = { startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, fontFamily: 'inherit' } as const
  if (id === 'brandy') return { ...base, theme: 'dark' }
  return {
    ...base,
    theme: 'base',
    themeVariables: {
      darkMode: !themeOf(id).light,
      background: read('--card'),
      primaryColor: read('--card-hi'),
      primaryTextColor: read('--text'),
      primaryBorderColor: read('--accent'),
      lineColor: read('--muted'),
      textColor: read('--text'),
      edgeLabelBackground: read('--card'),
    },
  }
}
