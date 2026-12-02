import { useEffect, useState } from 'react'
import type { ViewGrantInfo } from '../../../shared/remote/view.ts'
import { api } from '../api'
import { errorText } from '../notice'

/** "Pastas liberadas": what other computers may view of this machine beyond its projects. */
export function RemoteGrants() {
  const [grants, setGrants] = useState<ViewGrantInfo[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    const load = () => void api.remote.grants().then((g) => alive && setGrants(g)).catch((e) => alive && setError(errorText(e)))
    load()
    // a grant arrives from the other computer while this panel is open
    const t = setInterval(load, 4000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])

  const remove = async (id: string) => {
    try {
      await api.remote.revokeGrant(id)
      setGrants((g) => g.filter((x) => x.id !== id))
      setError('')
    } catch (e) {
      setError(errorText(e))
    }
  }

  return (
    <div className="rp-section">
      <h4>Pastas liberadas</h4>
      {error && <p className="rp-error" role="alert">{error}</p>}
      {grants.length === 0 && <p className="rp-hint">Nenhuma. Outros computadores veem só os arquivos dos projetos visíveis.</p>}
      {grants.map((g) => (
        <div key={g.id} className="rp-device">
          <div className="rp-device-main">
            <span className="rp-device-name" title={g.dir}>{g.dir}</span>
            <span className="rp-device-sub">para {g.deviceName}</span>
          </div>
          <button className="rp-link danger" onClick={() => void remove(g.id)}>Remover</button>
        </div>
      ))}
    </div>
  )
}
