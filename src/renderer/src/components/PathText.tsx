// Plain text (no Markdown) whose paths are links: summaries and cards.
import { memo, useMemo, type ReactNode } from 'react'
import { pathPieces, type TextPiece } from '../path-detect'
import { useFileLinks, type FileTargets } from '../useFileLinks'
import { FileLink, MissingFileLink } from './MessageLinks'

function piece(p: Exclude<TextPiece, string>, targets: FileTargets, key: number): ReactNode {
  const target = targets?.found.get(p.path)
  const shown = p.code ? <code>{p.raw}</code> : p.raw
  if (target) return <FileLink key={key} projectId={targets!.projectId} target={target}>{shown}</FileLink>
  if (targets?.missing.has(p.path)) return <MissingFileLink key={key} path={p.path}>{shown}</MissingFileLink>
  // as written
  return p.source ?? p.raw
}

/** `projectId`: where relative paths start (NO_PROJECT when there is no folder) */
export const PathText = memo(function PathText({ text, projectId }: { text: string; projectId: string }) {
  const targets = useFileLinks(projectId, text)
  const pieces = useMemo(() => pathPieces(text), [text])
  return <>{pieces.map((p, i) => (typeof p === 'string' ? p : piece(p, targets, i)))}</>
})
