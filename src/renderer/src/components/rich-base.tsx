// What every markdown renderer of the app shares. Raw HTML is never rendered
// (no rehype-raw): react-markdown escapes it, which keeps agent output safe.
import type { Components, Options } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import remarkSoftBreaks from './remarkSoftBreaks'

// Hoisted so every render reuses the same plugin lists.
export const REMARK: NonNullable<Options['remarkPlugins']> = [remarkGfm, remarkSoftBreaks]
export const REHYPE: Options['rehypePlugins'] = [[rehypeHighlight, { detect: false, ignoreMissing: true }]]

/** Bold text that ends in a colon ("**Falta:**") names a section: it gets its own tone. */
export const Strong: NonNullable<Components['strong']> = ({ node: _, children, ...props }) => {
  const last = Array.isArray(children) ? children[children.length - 1] : children
  const label = typeof last === 'string' && last.trimEnd().endsWith(':')
  return (
    <strong {...props} className={label ? 'md-label' : undefined}>
      {children}
    </strong>
  )
}

export const TableWrap: NonNullable<Components['table']> = ({ children }) => (
  <div className="table-wrap">
    <table>{children}</table>
  </div>
)
