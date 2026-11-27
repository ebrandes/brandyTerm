import { useEffect, useRef, useState } from 'react'
import type { BrowserState } from '../../../../shared/browser-types.ts'
import { api } from '../../api'
import { BrowserBar } from './BrowserBar'
import { BrowserTabs } from './BrowserTabs'
import { DeviceToolbar } from './DeviceToolbar'
import { ImportPanel } from './ImportPanel'
import { useBrowserStage } from './useBrowserStage'

interface Props {
  state: BrowserState
  onMinimize: () => void
}

export function BrowserPanel({ state, onMinimize }: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const [importing, setImporting] = useState(false)
  // the page is a native view above this window: the import panel replaces it while shown
  useBrowserStage(stage, importing)
  // maximized means in focus: the browser's shortcuts act on it
  useEffect(() => {
    void api.browser.setPanelOpen(true)
    return () => void api.browser.setPanelOpen(false)
  }, [])

  return (
    <div
      className="browser-back"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onMinimize() }}
      onKeyDown={(e) => { if (e.key === 'Escape') onMinimize() }}
    >
      <section className="browser-panel" aria-label="Navegador interno">
        <BrowserTabs tabs={state.tabs} activeId={state.activeId} />
        {/* key: each tab has its own address field */}
        <BrowserBar key={state.activeId} state={state} importing={importing} onImport={() => setImporting((v) => !v)} onMinimize={onMinimize} />
        <DeviceToolbar device={state.device} scale={state.scale} />
        {state.error && <p className="browser-error" role="alert">{state.error}</p>}
        <div className="browser-stage" ref={stage}>
          {importing && <ImportPanel onClose={() => setImporting(false)} />}
        </div>
      </section>
    </div>
  )
}
