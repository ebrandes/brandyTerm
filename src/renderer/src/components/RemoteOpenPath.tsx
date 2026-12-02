import { useEffect, useState, type FormEvent } from 'react'
import type { RemoteHostInfo } from '../../../shared/remote/machine.ts'
import { api } from '../api'
import { openRemoteFile } from '../remote/remote-view-store'
import { typedPath } from '../remote/remote-view'

/** "Ver arquivo de outra máquina": a path as it is written there. Shown while a paired machine is online. */
export function RemoteOpenPath() {
  const [hosts, setHosts] = useState<RemoteHostInfo[]>([])
  const [picked, setPicked] = useState('')
  const [path, setPath] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    const off = api.remote.onHosts(setHosts)
    void api.remote.hosts().then((h) => alive && setHosts(h)).catch(() => {})
    return () => {
      alive = false
      off()
    }
  }, [])
  const online = hosts.filter((h) => h.online)
  if (!online.length) return null
  const machineId = online.some((h) => h.machine.id === picked) ? picked : online[0].machine.id

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!typedPath(path)) return setError('Informe o caminho completo do arquivo naquela máquina.')
    setError('')
    openRemoteFile({ machineId, path })
  }

  return (
    <form className="rp-section" onSubmit={submit}>
      <h4>Ver arquivo de outra máquina</h4>
      <label className="rp-field">
        Máquina
        <select className="rp-select" value={machineId} onChange={(e) => setPicked(e.target.value)}>
          {online.map((h) => <option key={h.machine.id} value={h.machine.id}>{h.machine.name}</option>)}
        </select>
      </label>
      <label className="rp-field">
        Caminho do arquivo
        <input value={path} onChange={(e) => setPath(e.target.value)} spellCheck={false} />
      </label>
      {error && <p className="rp-error" role="alert">{error}</p>}
      <button className="rp-btn sm" type="submit">Ver</button>
    </form>
  )
}
