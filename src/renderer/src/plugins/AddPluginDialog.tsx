import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, X } from 'lucide-react'
import { api } from '../api'
import { report } from '../notice'
import { PluginReview } from './PluginReview'
import { useAddPlugin } from './use-add-plugin'
import '../connectors/connectors.css'
import './plugins.css'

interface Props {
  /** opened from "Ferramentas" */
  tool: boolean
  /** the project in view, to turn the package on there too */
  projectId?: string
  onClose: () => void
}

const spinner = <Loader2 size={13} className="spin" />

/** Origin, then the security review, then the result. Installing needs the checkbox and the button. */
export function AddPluginDialog({ tool, projectId, onClose }: Props) {
  const [origin, setOrigin] = useState('')
  const s = useAddPlugin(projectId)
  const title = tool ? 'Adicionar ferramenta ou skill' : 'Adicionar plugin ou skill'
  const fileManager = api.platform === 'win32' ? 'Explorador de Arquivos' : api.platform === 'darwin' ? 'Finder' : 'gerenciador de arquivos'
  const choose = () =>
    void api.pluginAdd.pickFolder().then((dir) => {
      if (!dir) return
      setOrigin(dir)
      void s.analyze(dir)
    }).catch(report)

  // portal: the sidebar's section styles must not leak into the dialog
  return createPortal(
    <div className="modal-back" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal conn-modal add-modal">
        <header className="conn-modal-head">
          <h3>{title}</h3>
          <button className="icon-btn sm" onClick={onClose} disabled={s.busy === 'install'} aria-label="Fechar"><X size={14} /></button>
        </header>

        {!s.done && !s.analysis && (
          <form className="conn-form" onSubmit={(e) => { e.preventDefault(); if (origin.trim() && !s.busy) void s.analyze(origin) }}>
            <label className="conn-field">
              URL do GitHub, plugin de um marketplace (nome@marketplace) ou pasta local
              <input autoFocus value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="https://github.com/dono/repo" spellCheck={false} />
            </label>
            <p className="conn-hint">
              O app baixa ou copia o conteúdo e mostra o que há nele. Nada é executado e nada é instalado antes da sua confirmação.
              {tool && ' O que for instalado aparece na lista Plugins.'}
            </p>
            <div className="conn-actions">
              <button type="button" disabled={!!s.busy} onClick={choose} title={`Abre o ${fileManager}`}>Escolher pasta…</button>
              <button type="submit" className="primary-sm" disabled={!!s.busy || !origin.trim()}>
                {s.busy === 'analyze' && spinner}
                {s.busy === 'analyze' ? 'Analisando…' : 'Analisar'}
              </button>
            </div>
          </form>
        )}

        {!s.done && s.analysis && !s.review && (
          <div className="conn-form">
            <p className="conn-hint">{s.analysis.items.length} itens em <code>{s.analysis.origin}</code>. Escolha um para revisar.</p>
            <div className="add-items">
              {s.analysis.items.map((item) => (
                <button key={item.key} className="conn-preset" disabled={!!s.busy} onClick={() => void s.inspect(item.key)}>
                  <strong>{item.name}</strong>
                  <span>{item.kind === 'skill' ? 'skill' : 'plugin'}{item.description ? ` · ${item.description}` : ''}</span>
                </button>
              ))}
            </div>
            <div className="conn-actions">
              {s.busy === 'inspect' && spinner}
              <button disabled={!!s.busy} onClick={s.back}>Voltar</button>
            </div>
          </div>
        )}

        {!s.done && s.review && (
          <div className="conn-form">
            <PluginReview review={s.review} />
            {s.scanned && <div className={`add-scan${s.scanned.blocked ? ' blocked' : ''}`}>Claude Security: {s.scanned.summary}</div>}
            {s.busy === 'scan' && <p className="conn-hint">Revisando com o Claude Security. Pode levar até 30 minutos.</p>}
            <label className="conn-trust">
              <input type="checkbox" checked={s.read} disabled={!!s.busy} onChange={(e) => s.setRead(e.target.checked)} />
              Li o que este pacote contém
            </label>
            <div className="conn-actions">
              <button disabled={!!s.busy} onClick={s.back}>Voltar</button>
              <button disabled={!!s.busy} onClick={() => void s.scan()} title="Opcional. Gasta tokens da sua conta e pode levar até 30 minutos.">
                {s.busy === 'scan' && spinner}
                Revisar com Claude Security
              </button>
              <button className="primary-sm" disabled={!!s.busy || !s.read} onClick={() => void s.install()}>
                {s.busy === 'install' && spinner}
                {s.scanned?.blocked ? 'Instalar mesmo assim' : 'Instalar'}
              </button>
            </div>
          </div>
        )}

        {s.done && (
          <div className="conn-form">
            <p><code>{s.done.id}</code> foi instalado e ligado. Vale a partir da próxima execução de uma thread do Claude.</p>
            {s.done.aviso && <div className="add-warn">⚠ {s.done.aviso}</div>}
            <div className="conn-actions">
              <button className="primary-sm" onClick={onClose}>Concluir</button>
            </div>
          </div>
        )}

        {s.erro && <div className="add-warn" role="alert">{s.erro}</div>}
      </div>
    </div>,
    document.body
  )
}
