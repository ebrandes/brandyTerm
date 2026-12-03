import { memo, useMemo } from 'react'
import Markdown, { defaultUrlTransform, type Components, type Options, type UrlTransform } from 'react-markdown'
import { PreBlock } from './CodeBlock'
import { REHYPE, REMARK, Strong, TableWrap } from './rich-base'
import { RichAnchor, RichCode } from './RichLinks'
import { ViewerAnchor } from './ViewerAnchor'
import remarkPathLinks from '../rich-links'
import { hrefPath, isDiskHref } from '../path-detect'
import { FileTargetsContext, useFileLinks } from '../useFileLinks'
import './markdown.css'

const REMARK_LINKED: Options['remarkPlugins'] = [...REMARK, remarkPathLinks]

/** keeps "file:" and "C:\…" targets, which react-markdown would drop: RichAnchor never navigates to them */
const keepDiskHrefs: UrlTransform = (url, key) => (key === 'href' && isDiskHref(url) && hrefPath(url) ? url : defaultUrlTransform(url))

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
  /** with onLink: the folder of the text's own file, where its relative links start */
  linkBase?: string
}

export const Rich = memo(function Rich({ text, projectId, filesIn = projectId, imageSrc, onLink, linkBase = '' }: RichProps) {
  const targets = useFileLinks(filesIn, text)
  const components = useMemo<Components>(
    () => ({
      ...STATIC,
      pre: ({ children }) => <PreBlock projectId={projectId}>{children}</PreBlock>,
      ...(imageSrc ? { img: ({ src, alt }) => <img src={imageSrc(String(src ?? ''))} alt={alt ?? ''} loading="lazy" /> } : {}),
      // the artifact viewer handles its own web and anchor links
      ...(onLink
        ? {
            a: ({ node: _, ...props }) => <ViewerAnchor {...props} filesIn={filesIn} base={linkBase} onLink={onLink} />
          }
        : {})
    }),
    [projectId, filesIn, imageSrc, onLink, linkBase]
  )
  return (
    <div className="rich">
      <FileTargetsContext.Provider value={targets}>
        <Markdown urlTransform={keepDiskHrefs} remarkPlugins={filesIn ? REMARK_LINKED : REMARK} rehypePlugins={REHYPE} components={components}>
          {text}
        </Markdown>
      </FileTargetsContext.Provider>
    </div>
  )
})
