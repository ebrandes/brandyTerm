// Links of a Markdown file open in the viewer: paths become file links, the rest stays with the viewer.
import type { ReactNode } from 'react'
import { resolveRelative } from '../artifacts'
import { hrefPath, isDiskHref, isWebLink } from '../path-detect'
import { FileTargetsContext, useFileLinks } from '../useFileLinks'
import { RichAnchor } from './RichLinks'

interface Props {
  href?: string
  children?: ReactNode
  'data-path'?: string
  filesIn?: string
  /** folder of the Markdown file */
  base: string
  onLink: (href: string) => boolean
}

export function ViewerAnchor({ filesIn, base, onLink, ...link }: Props) {
  const { href = '', children } = link
  // paths in prose, absolute ones and "file:" urls mean the same wherever the text is
  const anywhere = !!link['data-path'] || isDiskHref(href) || href.startsWith('/')
  // a relative link starts at the file's own folder
  const written = !anywhere && !isWebLink(href) && !/^mailto:/i.test(href) && hrefPath(href) ? href : null
  const rel = written ? resolveRelative(base, written) : null
  const own = useFileLinks(rel ? filesIn : undefined, rel ? `[l](<${encodeURI(rel)}>)` : '')
  if (anywhere) return <RichAnchor {...link} />
  if (rel && own && (own.found.has(rel) || own.missing.has(rel)))
    return (
      <FileTargetsContext.Provider value={own}>
        <RichAnchor data-path={rel}>{children}</RichAnchor>
      </FileTargetsContext.Provider>
    )
  return (
    <a href={href} target="_blank" rel="noreferrer" title={href} onClick={(e) => onLink(href) && e.preventDefault()}>
      {children}
    </a>
  )
}
