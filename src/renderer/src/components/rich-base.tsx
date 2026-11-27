// What every markdown renderer of the app shares. Raw HTML is never rendered
// (no rehype-raw): react-markdown escapes it, which keeps agent output safe.
import type { Components, Options } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import remarkSoftBreaks from './remarkSoftBreaks'

// Hoisted so every render reuses the same plugin lists.
export const REMARK: NonNullable<Options['remarkPlugins']> = [remarkGfm, remarkSoftBreaks]
export const REHYPE: Options['rehypePlugins'] = [[rehypeHighlight, { detect: false, ignoreMissing: true }]]

export const TableWrap: NonNullable<Components['table']> = ({ children }) => (
  <div className="table-wrap">
    <table>{children}</table>
  </div>
)
