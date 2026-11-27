import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Download, KeyRound, Minimize2, RotateCw, X } from 'lucide-react'
import type { BrowserState } from '../../../../shared/browser-types.ts'
import { shortcutLabel } from '../../../../shared/browser-shortcuts.ts'
import { api } from '../../api'

interface Props {
  state: BrowserState
  importing: boolean
  onImport: () => void
  onMinimize: () => void
}

export function BrowserBar({ state, importing, onImport, onMinimize }: Props) {
  const [text, setText] = useState(state.url)
  const [editing, setEditing] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => { if (!editing) setText(state.url) }, [state.url, editing])
  // an empty tab of the user's: ready to type
  useEffect(() => { if (state.fresh && !state.url) input.current?.focus() }, [])

  return (
    <div className="browser-bar">
      <button className="icon-btn" disabled={!state.canGoBack} onClick={() => void api.browser.nav('back')} aria-label="Voltar" title="Voltar">
        <ArrowLeft size={16} />
      </button>
      <button className="icon-btn" disabled={!state.canGoForward} onClick={() => void api.browser.nav('forward')} aria-label="Avançar" title="Avançar">
        <ArrowRight size={16} />
      </button>
      <button
        className="icon-btn"
        onClick={() => void api.browser.nav(state.loading ? 'stop' : 'reload')}
        aria-label={state.loading ? 'Parar' : 'Recarregar'}
        title={state.loading ? 'Parar' : `Recarregar (${shortcutLabel(api.platform, 'reload')})`}
      >
        {state.loading ? <X size={16} /> : <RotateCw size={15} />}
      </button>
      <form
        className="browser-address"
        onSubmit={(e) => {
          e.preventDefault()
          input.current?.blur()
          void api.browser.navigate(text)
        }}
      >
        <input
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={(e) => { setEditing(true); e.target.select() }}
          onBlur={() => setEditing(false)}
          placeholder="Digite um endereço ou pesquise"
          aria-label="Endereço"
          spellCheck={false}
          autoComplete="off"
        />
      </form>
      {state.logins.length === 1 && (
        <button className="browser-btn" onClick={() => void api.browser.fill(state.logins[0])} title="Preencher com a senha salva">
          <KeyRound size={14} /> <span>{state.logins[0] || 'Preencher senha'}</span>
        </button>
      )}
      {state.logins.length > 1 && (
        <select className="browser-btn" value="-1" aria-label="Preencher com um login salvo"
          onChange={(e) => void api.browser.fill(state.logins[Number(e.target.value)])}>
          <option value="-1" disabled>Preencher login…</option>
          {state.logins.map((u, i) => <option key={u} value={i}>{u || '(sem usuário)'}</option>)}
        </select>
      )}
      <button className="browser-btn" onClick={onImport} aria-pressed={importing}>
        <Download size={14} /> <span>Importar do Chrome</span>
      </button>
      <button className="icon-btn" onClick={onMinimize} aria-label="Minimizar navegador" title="Minimizar">
        <Minimize2 size={15} />
      </button>
      <button
        className="icon-btn" onClick={() => void api.browser.close()} aria-label="Fechar navegador"
        title="Fechar navegador (fecha as abas e libera a memória; os logins ficam salvos)"
      >
        <X size={17} />
      </button>
    </div>
  )
}
