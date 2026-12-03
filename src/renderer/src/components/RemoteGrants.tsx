import { useEffect, useState } from 'react'
import { Folder, X } from 'lucide-react'
import type { ViewGrantInfo } from '../../../shared/remote/view.ts'
import { api } from '../api'
import { errorText } from '../notice'
import { shortDir } from '../machine-groups'
import { RemoteList } from './RemoteList'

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
    <RemoteList title="Pastas liberadas" tip="O que outros computadores podem ver além dos arquivos dos projetos visíveis" count={grants.length} empty="nenhuma" error={error || undefined}>
      {grants.map((g) => (
        <div key={g.id} className="rp-item">
          <div className="rp-line" title={`${g.dir} · para ${g.deviceName}`}>
            <Folder size={12} />
            <span className="rp-item-name">{shortDir(g.dir)}</span>
            <span className="rp-meta">{g.deviceName}</span>
            <span className="rp-acts">
              <button className="rp-act danger" aria-label={`Remover ${g.dir}`} title="Remover" onClick={() => void remove(g.id)}>
                <X size={13} />
              </button>
            </span>
          </div>
        </div>
      ))}
    </RemoteList>
  )
}
