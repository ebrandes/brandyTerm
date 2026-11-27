import { useCallback, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { ProjectContextMenu, type MenuItem } from './ProjectContextMenu'

interface Props {
  className: string
  title: string
  label: string
  items: () => MenuItem[]
  onActivate: (e: { metaKey: boolean; ctrlKey: boolean }) => void
  children: ReactNode
}

/** a link in a message: click or Enter acts, right-click (or the menu key) opens its menu */
export function LinkShell({ className, title, label, items, onActivate, children }: Props) {
  const ref = useRef<HTMLAnchorElement>(null)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const close = useCallback((refocus: boolean) => {
    setAt(null)
    if (refocus) ref.current?.focus()
  }, [])

  const onClick = (e: MouseEvent) => {
    e.preventDefault()
    // a drag over the link selects its text (to copy the path): that is not a click
    if (window.getSelection()?.toString()) return
    onActivate(e)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    onActivate(e)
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
      <a ref={ref} className={className} role="link" tabIndex={0} title={title} onClick={onClick} onKeyDown={onKeyDown} onContextMenu={onContextMenu}>
        {children}
      </a>
      {at && <ProjectContextMenu x={at.x} y={at.y} label={label} items={items()} onClose={close} />}
    </>
  )
}
