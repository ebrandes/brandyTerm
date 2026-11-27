// The desktop's markdown (same plugins, code frame and stylesheet) without what needs the app's api:
// no file links, no "Rodar", no diagrams. Only web addresses become links.
import { memo } from 'react'
import Markdown, { type Components } from 'react-markdown'
import { CodeFrame, InlineCode, readPre } from '../components/CodeView'
import { REHYPE, REMARK, TableWrap } from '../components/rich-base'
import { isWebLink } from '../path-detect'
import '../components/markdown.css'

const COMPONENTS: Components = {
  a: ({ href, children }) =>
    href && isWebLink(href) ? (
      <a href={href} target="_blank" rel="noreferrer">
        {children}
      </a>
    ) : (
      <>{children}</>
    ),
  code: ({ className, children }) => <InlineCode className={className}>{children}</InlineCode>,
  pre: ({ children }) => {
    const pre = readPre(children)
    return (
      <CodeFrame lang={pre.lang} code={pre.raw}>
        {pre.children}
      </CodeFrame>
    )
  },
  // the page's policy blocks remote images and a phone cannot read the computer's files
  img: ({ alt }) => <span className="m-hint">[imagem{alt ? `: ${alt}` : ''}]</span>,
  table: TableWrap
}

export const MobileRich = memo(function MobileRich({ text }: { text: string }) {
  return (
    <div className="rich">
      <Markdown remarkPlugins={REMARK} rehypePlugins={REHYPE} components={COMPONENTS}>
        {text}
      </Markdown>
    </div>
  )
})
