import { Download, Loader2 } from 'lucide-react'
import type { PluginInfo } from '../types'
import { PluginCoverage } from '../components/PluginCoverage'
import { api } from '../api'

/** One built-in plugin or tool: state on one line; install, coverage and review open below it. */
export function PluginRow({ plugin: p, open, onToggle }: { plugin: PluginInfo; open: boolean; onToggle: () => void }) {
  const canInstall = p.optional && !p.dir
  const blocked = p.review?.blocked && !p.dir
  const status = p.installing ? 'revisando…' : p.dir ? (p.version ?? 'ativo') : blocked ? 'bloqueado' : p.optional ? 'opcional' : 'ausente'
  // installed but not acting on some agent is not the same as active
  const partial = !!p.dir && !!p.coverage?.some((c) => !c.ok)
  return (
    <div className="plugin-row" data-row>
      <button className="agent-row plugin-main" onClick={onToggle} title={p.error ?? (p.installing ? p.note : p.dir) ?? p.note}>
        <span className={`dot ${partial ? 'dot-partial' : p.dir ? 'dot-ok' : 'dot-off'}`} />
        <span>{p.name}</span>
        <span className="agent-note">{status}</span>
      </button>
      {canInstall && (open || p.installing) && (
        <button
          className="icon-btn sm"
          disabled={p.installing}
          aria-label={`Instalar ${p.name}`}
          title={`Instalar ${p.name}`}
          onClick={() => void api.installPlugin({ id: p.id })}
        >
          {p.installing ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
        </button>
      )}
      {p.error && open && <div className="plugin-error">{p.error}</div>}
      {p.coverage && open && <PluginCoverage list={p.coverage} />}
      {p.review && open && (
        <div className={blocked ? 'plugin-error' : 'plugin-review'}>
          Claude Security: {p.review.summary}
          {blocked && ' — instalação parada até você revisar.'}
          <div className="plugin-actions">
            {p.review.report && <button onClick={() => void api.openPluginReport(p.id)}>Ver relatório</button>}
            {blocked && !p.installing && (
              <button className="danger" onClick={() => void api.installPlugin({ id: p.id, force: true })}>
                Instalar mesmo assim
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
