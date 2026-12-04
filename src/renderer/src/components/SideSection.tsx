import { createContext, useContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import './side-section.css'

/** Where a section puts its summary: a slot on the drawer's title line (null until it mounts). */
export interface FlatSlots {
  summary: HTMLElement | null
}

/**
 * The drawer's slots for its panels: one panel per screen, so there is no header to fold and the title is the
 * drawer's own. `false` outside the drawer (panels that check it render their own heading).
 */
export const SideFlat = createContext<FlatSlots | false>(false)

interface Props {
  /** names the body: `side-<id>` */
  id: string
  /** muted text next to the drawer's title, e.g. a count */
  summary?: ReactNode
  /** tooltip of that text: the details the short summary leaves out; its first line replaces the summary */
  hint?: string
  /** controls on the right of the section's top line */
  actions?: ReactNode
  /** labeled buttons (`.side-tool`) on the first line of the body */
  tools?: ReactNode
  children: ReactNode
}

/** A drawer panel: summary next to the drawer's title, then actions, tools and the body. */
export function SideSection({ id, summary, hint, actions, tools, children }: Props) {
  const flat = useContext(SideFlat)
  // first line only: the rest of a long hint stays in the tooltip
  const said = hint?.split('\n')[0] ?? summary
  const slot = flat ? flat.summary : null
  return (
    <section className="side-sec side-flat">
      {slot && said !== undefined && createPortal(<span title={hint}>{said}</span>, slot)}
      {actions && (
        <div className="side-head side-flat-head">
          <span className="side-actions">{actions}</span>
        </div>
      )}
      <div className="side-body" id={`side-${id}`}>
        {tools && <div className="side-tools">{tools}</div>}
        {children}
      </div>
    </section>
  )
}
