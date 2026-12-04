import { createContext, useContext, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight } from 'lucide-react'
import { readOpen, writeOpen } from '../side-state'
import './side-section.css'

/** Where a flat section puts its summary: a slot on the drawer's title line (null until it mounts). */
export interface FlatSlots {
  summary: HTMLElement | null
}

/**
 * Flat mode, for the drawer: one panel per screen, so the header does not fold, the body is always open and the title
 * goes (the drawer shows its own). The summary (the `hint` wording, else `summary`) moves next to the drawer's title;
 * actions and tools stay. `false` by default: the sidebar is unchanged.
 */
export const SideFlat = createContext<FlatSlots | false>(false)

const store = () => (typeof localStorage === 'undefined' ? undefined : localStorage)

interface Props {
  /** remembered as `brandy.side.<id>` */
  id: string
  title: string
  /** muted text on the right of the header, e.g. a count */
  summary?: ReactNode
  /** tooltip of the header: the details the short summary leaves out */
  hint?: string
  /** controls on the far right of the header; clicking them never toggles the section */
  actions?: ReactNode
  /** labeled buttons (`.side-tool`) on the first line of the open body */
  tools?: ReactNode
  /** shows the body regardless of the remembered state (e.g. a pending login) */
  forceOpen?: boolean
  /** state while nothing is remembered; closed by default */
  defaultOpen?: boolean
  /** what stays in sight while closed */
  peek?: ReactNode
  children: ReactNode
}

/** Collapsible sidebar section: title, summary, actions and chevron on one line. */
export function SideSection({ id, title, summary, hint, actions, tools, forceOpen, defaultOpen, peek, children }: Props) {
  const flat = useContext(SideFlat)
  const [stored, setStored] = useState(() => readOpen(store(), id, defaultOpen))
  if (flat) {
    // first line only: the rest of a long hint stays in the tooltip
    const said = hint?.split('\n')[0] ?? summary
    return (
      <section className="side-sec side-flat">
        {flat.summary && said !== undefined && createPortal(<span title={hint}>{said}</span>, flat.summary)}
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
  const open = stored || !!forceOpen
  const toggle = () => {
    const next = !open
    setStored(next)
    writeOpen(store(), id, next)
  }
  return (
    <section className="side-sec">
      <div className="side-head side-sec-head">
        <button className="side-sec-toggle" onClick={toggle} aria-expanded={open} aria-controls={`side-${id}`} title={hint}>
          <span className="side-title">{title}</span>
          {summary !== undefined && <span className="side-summary">{summary}</span>}
        </button>
        {actions && (
          <span className="side-actions" onClick={(e) => e.stopPropagation()}>
            {actions}
          </span>
        )}
        {/* on the right so every section title shares the static headers' left edge; the button above has the keyboard */}
        <span className="side-chev-hit" aria-hidden onClick={toggle}>
          <ChevronRight size={12} className={`side-chev${open ? ' open' : ''}`} />
        </span>
      </div>
      {(open || peek) && (
        <div className="side-body" id={`side-${id}`}>
          {open && tools && <div className="side-tools">{tools}</div>}
          {open ? children : peek}
        </div>
      )}
    </section>
  )
}
