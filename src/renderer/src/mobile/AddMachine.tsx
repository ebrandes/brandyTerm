// Another computer: one already paired tells which ones it sees on the network; each still asks for its own code.
import { useEffect, useState } from 'react'
import type { DiscoveredHost } from '../../../shared/remote/machine.ts'
import type { Identity } from './identity.ts'
import type { SavedHost } from './hosts-store.ts'
import type { HostLink } from './link.ts'
import { pairByCode, pairError } from './pair.ts'
import { Header, Platform, useAction } from './ui.tsx'

/** discovery on the network takes a moment to answer */
const POLL_MS = 3000

function useNeighbours(links: HostLink[]): DiscoveredHost[] {
  const [found, setFound] = useState<DiscoveredHost[]>([])
  useEffect(() => {
    let alive = true
    const ask = async (): Promise<void> => {
      const lists = await Promise.all(links.filter(l => l.status === 'online')
        .map(l => l.request<DiscoveredHost[]>('remote:peers').catch(() => [])))
      const byId = new Map(lists.flat().map(h => [h.machineId, h]))
      for (const l of links) byId.delete(l.host.machine.id)
      if (alive) setFound([...byId.values()])
    }
    void ask()
    const timer = window.setInterval(() => void ask(), POLL_MS)
    return () => { alive = false; window.clearInterval(timer) }
  }, [links])
  return found
}

export function AddMachine({ identity, links, onPaired, onBack }: {
  identity: Identity; links: HostLink[]; onPaired: (host: SavedHost) => void; onBack: () => void
}) {
  const found = useNeighbours(links)
  // with nothing paired yet, the computer to pair is the one that served this page
  const first = links.length === 0
  const [address, setAddress] = useState(first ? location.host : '')
  const [code, setCode] = useState('')
  const { busy, error, run } = useAction()
  const submit = (): void => {
    void run(async () => {
      try {
        onPaired(await pairByCode(identity, address.trim(), code))
      } catch (e) {
        throw new Error(pairError(e))
      }
    })
  }
  return (
    <>
      <Header title={first ? 'Parear com código' : 'Adicionar computador'} onBack={onBack} />
      <form className="m-body" onSubmit={e => { e.preventDefault(); submit() }}>
        <p>
          {first
            ? 'No computador, abra “Acesso remoto”, clique em “Parear novo aparelho” e digite aqui o código de 16 caracteres.'
            : 'No outro computador, ligue o Acesso remoto e clique em “Parear novo aparelho”. Escolha-o abaixo e ' +
              'digite o código de 16 caracteres.'}
        </p>
        {!first && found.length === 0 && <p className="m-hint">Procurando computadores na rede…</p>}
        {found.map(h => (
          <button
            type="button" key={h.machineId} className={`m-row${address === h.address ? ' picked' : ''}`}
            onClick={() => setAddress(h.address)}
          >
            <span className="m-row-text"><strong>{h.name}</strong><Platform os={h.os} /></span>
          </button>
        ))}
        <label>Endereço (ip:porta)
          <input value={address} onChange={e => setAddress(e.target.value)} inputMode="url" autoCapitalize="none"
            autoCorrect="off" spellCheck={false} />
        </label>
        <label>{first ? 'Código do computador' : 'Código do outro computador'}
          <input className="m-code long" value={code} onChange={e => setCode(e.target.value.toUpperCase())}
            autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false} />
        </label>
        {error && <p className="m-error">{error}</p>}
        <button className="m-btn primary" disabled={!address.trim() || !code.trim() || busy}>
          {busy ? 'Pareando…' : 'Parear'}
        </button>
      </form>
    </>
  )
}
