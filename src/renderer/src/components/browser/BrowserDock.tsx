import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Globe } from 'lucide-react'
import type { BrowserState } from '../../../../shared/browser-types.ts'
import { api } from '../../api'
import { onShowBrowser } from '../../browser-links'
import { BrowserPanel } from './BrowserPanel'
import './browser.css'

/** the internal browser: a floating square on the project view; a click opens it, a click outside minimizes it */
export function BrowserDock() {
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<BrowserState | null>(null)
  const minimize = useCallback(() => setOpen(false), [])

  useEffect(() => {
    let alive = true
    const off = api.browser.onChange(setState)
    void api.browser.get().then((s) => alive && setState(s))
    return () => {
      alive = false
      off()
    }
  }, [])

  // a thread opened a page: show it while it works
  useEffect(() => api.browser.onReveal(() => setOpen(true)), [])

  // a web link clicked in a message maximizes the panel
  useEffect(() => onShowBrowser(() => setOpen(true)), [])

  const closed = state?.closed ?? false
  useEffect(() => { if (closed) setOpen(false) }, [closed])

  if (closed) {
    return (
      <button
        className="icon-btn"
        onClick={() => void api.browser.open().then(() => setOpen(true))}
        aria-label="Abrir navegador interno"
        title="Abrir navegador interno"
      >
        <Globe size={15} />
      </button>
    )
  }

  const where = state?.url ? state.title || state.url : ''
  return (
    <>
      <button
        className={`browser-square${state?.loading ? ' loading' : ''}`}
        onClick={() => void api.browser.open().then(() => setOpen(true))}
        aria-label="Abrir navegador interno"
        title={where ? `Navegador — ${where}` : 'Navegador interno'}
      >
        <Globe size={22} />
        {where && <span className="browser-square-dot" />}
      </button>
      {open && state && createPortal(<BrowserPanel state={state} onMinimize={minimize} />, document.body)}
    </>
  )
}
