// The `a` and `code` of a message: web addresses and paths found on disk become links.
import { createContext, useContext, type ReactNode } from 'react'
import { FileTargetsContext } from '../useFileLinks'
import { hrefPath, isWebLink, pathCandidate } from '../path-detect'
import { InlineCode, textOf } from './CodeView'
import { FileLink, WebLink } from './MessageLinks'

/** links do not nest: code inside a link stays plain code */
const InsideLink = createContext(false)

export function RichAnchor({ href, children, 'data-path': plain }: { href?: string; children?: ReactNode; 'data-path'?: string }) {
  const targets = useContext(FileTargetsContext)
  const inner = <InsideLink.Provider value>{children}</InsideLink.Provider>
  const path = plain ?? hrefPath(href ?? '')
  const target = path ? targets?.found.get(path) : undefined
  if (target) return <FileLink projectId={targets!.projectId} target={target}>{inner}</FileLink>
  // a path in prose that is not on disk is just text
  if (plain) return <>{children}</>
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
  return target ? <FileLink projectId={targets!.projectId} target={target}>{code}</FileLink> : code
}
