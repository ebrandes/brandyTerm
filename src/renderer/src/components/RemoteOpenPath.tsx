import { useState, type FormEvent } from 'react'
import { ChevronRight } from 'lucide-react'
import { api } from '../api'
import { openRemoteFile } from '../remote/remote-view-store'
import { typedPath } from '../remote/remote-view'
import { useRemoteHosts } from './use-remote-hosts'

/** "Ver arquivo de outra máquina": a path as it is written there. Shown while a paired machine is online. */
export function RemoteOpenPath() {
  const hosts = useRemoteHosts()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState('')
  const [path, setPath] = useState('')
  const [error, setError] = useState('')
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
    <div className="rp-list">
      <button className="rp-list-head rp-disclose" onClick={() => setOpen(!open)} aria-expanded={open}>
        <h4>Ver arquivo de outra máquina</h4>
        <ChevronRight size={12} className={open ? 'rp-turn' : undefined} />
      </button>
      {open && (
        <form className="rp-open" onSubmit={submit}>
          <select className="rp-field" aria-label="Máquina" value={machineId} onChange={(e) => setPicked(e.target.value)}>
            {online.map((h) => <option key={h.machine.id} value={h.machine.id}>{h.machine.name}</option>)}
          </select>
          <div className="rp-found">
            <input autoFocus aria-label="Caminho do arquivo" placeholder="Caminho do arquivo" value={path} onChange={(e) => setPath(e.target.value)} spellCheck={false} />
            <button className="rp-btn" type="submit">Ver</button>
          </div>
          {error && <p className="rp-error" role="alert">{error}</p>}
        </form>
      )}
    </div>
  )
}
