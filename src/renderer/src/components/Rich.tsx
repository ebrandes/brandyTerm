import { memo, useMemo } from 'react'
import Markdown, { type Components, type Options } from 'react-markdown'
import { PreBlock } from './CodeBlock'
import { InlineCode } from './CodeView'
import { REHYPE, REMARK, Strong, TableWrap } from './rich-base'
import { RichAnchor, RichCode } from './RichLinks'
import remarkPathLinks from '../rich-links'
import { FileTargetsContext, useFileLinks } from '../useFileLinks'
import './markdown.css'

const REMARK_LINKED: Options['remarkPlugins'] = [...REMARK, remarkPathLinks]

const STATIC: Components = {
  a: ({ node: _, ...props }) => <RichAnchor {...props} />,
  code: ({ className, children }) => <RichCode className={className}>{children}</RichCode>,
  table: TableWrap,
  strong: Strong
}

/** Markdown for agent output: GFM (tables, task lists, links), soft line breaks, highlighted code, runnable shell blocks. */
type RichProps = {
  text: string
  projectId?: string
  /** the project whose paths named in the text become links (default: projectId) */
  filesIn?: string
  /** rewrites image sources (artifact viewer: project files via brandy-art) */
  imageSrc?: (src: string) => string | undefined
  /** handles a link click instead of the default; return true when handled */
  onLink?: (href: string) => boolean
}

export const Rich = memo(function Rich({ text, projectId, filesIn = projectId, imageSrc, onLink }: RichProps) {
  const targets = useFileLinks(filesIn, text)
  const components = useMemo<Components>(
    () => ({
      ...STATIC,
      pre: ({ children }) => <PreBlock projectId={projectId}>{children}</PreBlock>,
      ...(imageSrc ? { img: ({ src, alt }) => <img src={imageSrc(String(src ?? ''))} alt={alt ?? ''} loading="lazy" /> } : {}),
      // the artifact viewer handles its own links and keeps plain code
      ...(onLink
        ? {
            code: ({ className, children }) => <InlineCode className={className}>{children}</InlineCode>,
            a: ({ href, children }) => (
              <a href={href} target="_blank" rel="noreferrer" title={href} onClick={(e) => onLink(String(href ?? '')) && e.preventDefault()}>
                {children}
              </a>
            )
          }
        : {})
    }),
    [projectId, imageSrc, onLink]
  )
  return (
    <div className="rich">
      <FileTargetsContext.Provider value={targets}>
        <Markdown remarkPlugins={filesIn ? REMARK_LINKED : REMARK} rehypePlugins={REHYPE} components={components}>
          {text}
        </Markdown>
      </FileTargetsContext.Provider>
    </div>
  )
})
