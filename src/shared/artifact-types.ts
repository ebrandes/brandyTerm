export type ArtifactKind = 'md' | 'mermaid' | 'html' | 'svg' | 'code'
export type MediaKind = 'video' | 'image' | 'audio'

/** media a thread named outside the project folder, or an image a tool returned (saved by the app) */
export interface CitedMedia {
  /** the only thing the window may ask brandy-art:// for: the path stays in main's state */
  id: string
  path: string
  name: string
  kind: MediaKind
  at: string
  /** the plan step running when it showed up */
  step?: string
}

/** an artifact read for the viewer; a file outside the project or gone reads as missing */
export type ArtifactContent =
  | { kind: 'missing' }
  | { kind: 'too-big'; size: number }
  | { kind: MediaKind | 'pdf'; size: number }
  /** nothing the viewer can show: a binary file or a folder */
  | { kind: 'none'; size: number; folder?: boolean }
  | { kind: ArtifactKind; text: string; lang?: string }
