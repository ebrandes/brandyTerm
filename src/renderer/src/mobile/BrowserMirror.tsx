// The computer's internal browser, live: the same tab and session the threads use.
import { useState } from 'react'
import { MirrorKeyboard } from './MirrorKeyboard.tsx'
import { MirrorScreen } from './MirrorScreen.tsx'
import type { HostLink } from './link.ts'
import { Header, Offline } from './ui.tsx'
import { useMirror } from './use-mirror.ts'

export function BrowserMirror({ link, onBack }: { link: HostLink; onBack: () => void }) {
  const m = useMirror(link)
  const [text, setText] = useState('')
  /** null while the bar shows the page's own address */
  const [address, setAddress] = useState<string | null>(null)
  const current = m.tabs?.tabs.find(t => t.id === (m.tabs?.watching ?? m.tabs?.activeId))
  return (
    <div className="m-mirror">
      <Header title="Navegador" sub={`ao vivo de ${link.host.machine.name}`} onBack={onBack} />
      <Offline link={link} />
      {!!m.tabs && m.tabs.tabs.length > 1 && (
        <nav className="m-tabs scroll">
          {m.tabs.tabs.map(t => (
            <button key={t.id} className={t.id === current?.id ? 'on' : ''} onClick={() => { setText(''); m.activate(t.id) }}>
              {t.title || t.url || 'Nova aba'}
            </button>
          ))}
        </nav>
      )}
      <form
        className="m-address"
        onSubmit={e => {
          e.preventDefault()
          if (address?.trim()) m.navigate(address.trim())
          setAddress(null)
          ;(document.activeElement as HTMLElement | null)?.blur()
        }}
      >
        <button type="button" disabled={!m.tabs?.canGoBack} onClick={() => m.nav('back')} aria-label="Voltar página">←</button>
        <button type="button" disabled={!m.tabs?.canGoForward} onClick={() => m.nav('forward')} aria-label="Avançar">→</button>
        <button type="button" onClick={() => m.nav(current?.loading ? 'stop' : 'reload')} aria-label="Recarregar">
          {current?.loading ? '✕' : '↻'}
        </button>
        <input
          value={address ?? current?.url ?? ''} onChange={e => setAddress(e.target.value)}
          onFocus={e => e.target.select()} inputMode="url" enterKeyHint="go" autoCapitalize="none" autoCorrect="off"
          spellCheck={false} aria-label="Endereço"
        />
      </form>
      {m.error && <p className="m-error m-pad">{m.error}</p>}
      {m.ended ? (
        <div className="m-body">
          <p>{m.ended}</p>
          <button className="m-btn" disabled={!m.online} onClick={m.restart}>Tentar de novo</button>
        </div>
      ) : m.frame ? (
        <MirrorScreen frame={m.frame} send={m.send} tapped={() => setText('')} />
      ) : (
        <div className="m-stage"><p className="m-hint">Esperando a imagem…</p></div>
      )}
      <MirrorKeyboard text={text} setText={setText} send={m.send} />
    </div>
  )
}
