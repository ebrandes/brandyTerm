import { useEffect, useState } from 'react'
import type { ConnectorView, Preset } from '../../../shared/connectors.ts'
import { api } from '../api'
import { report } from '../notice'
import { PresetIcon } from './PresetIcon'
import { authLabel, loginAfterAdd, notInstalled } from './catalog'

interface Props {
  /** this machine's installed connectors: their presets leave the catalog */
  list: ConnectorView[]
}

/**
 * "Prontos para conectar": the shipped presets not installed yet. Nothing runs and nothing is stored until
 * Conectar, which installs the preset and starts its login (browser, CLI or the token card) in one click.
 */
export function PresetCatalog({ list }: Props) {
  const [presets, setPresets] = useState<Preset[]>([])
  const [busy, setBusy] = useState<string>()

  useEffect(() => {
    let alive = true
    void api.connectors.presets().then((p) => { if (alive) setPresets(p) }).catch(report)
    return () => { alive = false }
  }, [])

  const ready = notInstalled(presets, list)
  if (ready.length === 0) return null

  const connect = async (p: Preset) => {
    setBusy(p.id)
    try {
      const { id } = await api.connectors.add({ preset: p.id, draft: { name: p.name, enabled: true } })
      const login = loginAfterAdd(id, p)
      if (login) await api.connectors.login(login).catch(report)
    } catch (e) {
      report(e)
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <details className="conn-catalog">
      <summary>Prontos para conectar <span className="conn-count">{ready.length}</span></summary>
      {ready.map((p) => (
        <div key={p.id} className="conn-cat-row" title={p.description}>
          <PresetIcon id={p.id} size={15} />
          <span className="conn-cat-text">
            <span className="conn-name">{p.name}</span>
            <span className="conn-count">{authLabel(p)}</span>
          </span>
          <button disabled={busy !== undefined} onClick={() => void connect(p)} aria-label={`Conectar ${p.name}`}>
            {busy === p.id ? 'Conectando…' : 'Conectar'}
          </button>
        </div>
      ))}
    </details>
  )
}
