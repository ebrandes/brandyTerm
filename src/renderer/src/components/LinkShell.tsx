import { useCallback, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { ProjectContextMenu, type MenuItem } from './ProjectContextMenu'

interface Props {
  className: string
  title: string
  label: string
  items: (anchor: HTMLElement | null) => MenuItem[]
  onActivate: (e: { metaKey: boolean; ctrlKey: boolean }, anchor: HTMLElement | null) => void
  /** the file this link previews: its neighbours in the block are found by it */
  view?: string
  /** shown right after the link: no toasts */
  error?: string | null
  children: ReactNode
}

/** a link in a message: click or Enter acts, right-click (or the menu key) opens its menu */
export function LinkShell({ className, title, label, items, onActivate, view, error, children }: Props) {
  const ref = useRef<HTMLAnchorElement>(null)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const close = useCallback((refocus: boolean) => {
    setAt(null)
    if (refocus) ref.current?.focus()
  }, [])

  const onClick = (e: MouseEvent) => {
    e.preventDefault()
    // a link may sit inside a clickable card: the click is the link's alone
    e.stopPropagation()
    // a drag over the link selects its text (to copy the path): that is not a click
    if (window.getSelection()?.toString()) return
    onActivate(e, ref.current)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.stopPropagation()
    if (e.key !== 'Enter') return
    e.preventDefault()
    onActivate(e, ref.current)
  }
  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const box = ref.current!.getBoundingClientRect()
    // the menu key sends no pointer position
    setAt(e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: box.left, y: box.bottom })
  }

  return (
    <>
      <a ref={ref} className={className} role="link" tabIndex={0} title={title} data-view={view} onClick={onClick} onKeyDown={onKeyDown} onContextMenu={onContextMenu}>
        {children}
      </a>
      {error && <span className="file-link-error" role="alert">{error}</span>}
      {at && (
        // React events cross the menu's portal: they must not reach the card around the link
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <ProjectContextMenu x={at.x} y={at.y} label={label} items={items(ref.current)} onClose={close} />
        </span>
      )}
    </>
  )
}
