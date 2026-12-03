// The `a` and `code` of a message: web addresses and paths found on disk become links.
import { createContext, useContext, type ReactNode } from 'react'
import { FileTargetsContext } from '../useFileLinks'
import { hrefPath, isDiskHref, isWebLink, pathCandidate } from '../path-detect'
import { InlineCode, textOf } from './CodeView'
import { FileLink, MissingFileLink, WebLink } from './MessageLinks'

/** links do not nest: code inside a link stays plain code */
const InsideLink = createContext(false)

export function RichAnchor({ href, children, 'data-path': plain }: { href?: string; children?: ReactNode; 'data-path'?: string }) {
  const targets = useContext(FileTargetsContext)
  const inner = <InsideLink.Provider value>{children}</InsideLink.Provider>
  const path = plain ?? hrefPath(href ?? '')
  const target = path ? targets?.found.get(path) : undefined
  if (target) return <FileLink projectId={targets!.projectId} target={target}>{inner}</FileLink>
  if (path && targets?.missing.has(path)) return <MissingFileLink path={path}>{inner}</MissingFileLink>
  // a path in prose that may not be one is just text; a disk address is never navigated to
  if (plain || (href && isDiskHref(href))) return <>{children}</>
  if (href && isWebLink(href)) return <WebLink href={href}>{inner}</WebLink>
  return (
    <a href={href} target="_blank" rel="noreferrer" title={href}>
      {inner}
    </a>
  )
}

export function RichCode({ className, children }: { className?: string; children?: ReactNode }) {
  const targets = useContext(FileTargetsContext)
  const nested = useContext(InsideLink)
  const code = <InlineCode className={className}>{children}</InlineCode>
  if (nested) return code
  const raw = textOf(children)
  if (isWebLink(raw)) return <WebLink href={raw.trim()}>{code}</WebLink>
  const path = targets ? pathCandidate(raw) : null
  const target = path ? targets!.found.get(path) : undefined
  if (target) return <FileLink projectId={targets!.projectId} target={target}>{code}</FileLink>
  return path && targets!.missing.has(path) ? <MissingFileLink path={path}>{code}</MissingFileLink> : code
}
