import { useEffect, useState, type FormEvent } from 'react'
import type { DiscoveredHost } from '../../../shared/remote/machine.ts'
import { api } from '../api'
import { errorText } from '../notice'
import { OsIcon } from './MachineChip'
import { PairWarning } from './PairWarning'
import { RemoteList } from './RemoteList'

function Discovered({ h }: { h: DiscoveredHost }) {
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const toggle = () => {
    setOpen(!open)
    setCode('')
    setError(undefined)
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!code.trim() || busy) return
    setBusy(true)
    setError(undefined)
    try {
      await api.remote.pair({ address: h.address, code: code.trim() })
      setCode('')
      setOpen(false)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={`rp-item${open ? ' open' : ''}`}>
      <button className="rp-line rp-line-btn" onClick={toggle} aria-expanded={open} title={`${h.name} · ${h.address} · na rede, ainda não pareado`}>
        <span className="dot dot-ok" />
        <OsIcon os={h.os} />
        <span className="rp-item-name">{h.name}</span>
        <span className="rp-hover-word">{open ? 'Fechar' : 'Parear'}</span>
      </button>
      {open && (
        <form className="rp-found" onSubmit={submit} onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.preventDefault()
          toggle()
        }}>
          <input autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="Código" aria-label={`Código de ${h.name}`} autoCapitalize="characters" spellCheck={false} autoComplete="off" maxLength={19} />
          <button type="submit" className="rp-btn" disabled={busy || !code.trim()}>Parear</button>
          {code.trim() && <PairWarning />}
          {error && <p className="rp-error">{error}</p>}
        </form>
      )}
    </div>
  )
}

/** "Computadores na rede": the ones waiting for a pairing code. */
export function RemoteNetwork() {
  const [found, setFound] = useState<DiscoveredHost[]>([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    // mDNS runs only while this list is open (the polling below keeps it alive; the main stops it if it stops)
    void api.remote.discover(true).catch(() => alive && setFailed(true))
    const load = () =>
      void api.remote.discovered().then((d) => {
        if (!alive) return
        setFound(d)
        setFailed(false)
      }).catch(() => alive && setFailed(true))
    load()
    const t = setInterval(load, 3000)
    return () => {
      alive = false
      clearInterval(t)
      void api.remote.discover(false).catch(() => {})
    }
  }, [])
  return (
    <RemoteList title="Na rede" tip="Computadores na rede" count={found.length} error={failed ? 'Não foi possível procurar computadores na rede.' : undefined}>
      {found.map((h) => <Discovered key={h.machineId} h={h} />)}
    </RemoteList>
  )
}
