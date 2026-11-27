import { Plus, X } from 'lucide-react'
import type { BrowserTabInfo } from '../../../../shared/browser-types.ts'
import { shortcutLabel } from '../../../../shared/browser-shortcuts.ts'
import { api } from '../../api'

export function BrowserTabs({ tabs, activeId }: { tabs: BrowserTabInfo[]; activeId: number | null }) {
  const close = shortcutLabel(api.platform, 'close-tab')
  return (
    <div className="browser-tabs">
      <div className="browser-tab-list" role="tablist" aria-label="Abas">
        {tabs.map((t) => {
          const name = t.title || t.url || 'Nova aba'
          return (
            <div key={t.id} className={`browser-tab${t.id === activeId ? ' active' : ''}${t.loading ? ' loading' : ''}`}>
              <button
                role="tab" aria-selected={t.id === activeId} className="browser-tab-name" title={name}
                onClick={() => void api.browser.activateTab(t.id)}
                onAuxClick={(e) => { if (e.button === 1) void api.browser.closeTab(t.id) }}
              >
                {name}
              </button>
              <button
                className="browser-tab-close" aria-label={`Fechar aba ${name}`} title={`Fechar aba (${close})`}
                onClick={() => void api.browser.closeTab(t.id)}
              >
                <X size={12} />
              </button>
            </div>
          )
        })}
      </div>
      <button
        className="icon-btn sm" onClick={() => void api.browser.newTab()} aria-label="Nova aba"
        title={`Nova aba (${shortcutLabel(api.platform, 'new-tab')})`}
      >
        <Plus size={15} />
      </button>
    </div>
  )
}
