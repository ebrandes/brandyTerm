// What clicking a file link does, and the menu's platform wording. Pure.
import type { ResolvedPath } from '../../shared/file-links.ts'

export type ClickAction = 'viewer' | 'open' | 'reveal'

/** kinds the in-app viewer renders (markdown, diagrams, pages, images, video, text and sources) */
const VIEWABLE = new Set(
  (
    'md markdown mmd mermaid html htm svg png jpg jpeg gif webp avif mp4 m4v mov webm ' +
    'txt text log csv tsv srt vtt ass json jsonl yaml yml toml ini xml env css scss ts tsx js jsx mjs cjs ' +
    'py rb php rs go java c h cpp swift kt sql sh bash zsh ps1'
  ).split(' ')
)

const extension = (path: string): string => /\.([^./]+)$/.exec(path)?.[1].toLowerCase() ?? ''

export function clickAction(target: ResolvedPath): ClickAction {
  // the viewer reads project files only
  if (target.kind === 'file' && target.rel && VIEWABLE.has(extension(target.rel))) return 'viewer'
  return target.canOpen ? 'open' : 'reveal'
}

export function revealLabel(platform: string): string {
  if (platform === 'darwin') return 'Mostrar no Finder'
  return platform === 'win32' ? 'Mostrar no Explorer' : 'Mostrar na pasta'
}
