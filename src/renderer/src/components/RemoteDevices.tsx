import { useEffect, useState } from 'react'
import type { TrustedDevice } from '../../../shared/remote/machine.ts'
import { lastSeenLabel, roleLabel } from '../machine-groups'
import { api } from '../api'
import { report } from '../notice'
import { OsIcon } from './MachineChip'

const TERMINAL_WARNING =
  'Liberar o terminal dá a este celular um shell completo neste computador, sem pedir aprovação a cada comando. Ele alcança qualquer arquivo seu, inclusive pastas escondidas do acesso remoto. Liberar?'

/** "Aparelhos pareados": who controls this machine and whom it controls. */
export function RemoteDevices() {
  const [devices, setDevices] = useState<TrustedDevice[]>([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    const load = () =>
      void api.remote.devices().then((d) => {
        if (!alive) return
        setDevices(d)
        setFailed(false)
      }).catch(() => alive && setFailed(true))
    load()
    const t = setInterval(load, 4000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])

  const remove = async ({ pub, role }: TrustedDevice) => {
    try {
      await api.remote.revoke({ pub, role })
      setDevices((d) => d.filter((x) => !(x.pub === pub && x.role === role)))
    } catch (e) {
      report(e)
    }
  }

  const allow = async (set: 'setTerminal' | 'setBrowser', pub: string, on: boolean) => {
    if (set === 'setTerminal' && on && !window.confirm(TERMINAL_WARNING)) return
    try {
      await api.remote[set]({ pub, on })
      const key = set === 'setTerminal' ? 'terminal' : 'browser'
      setDevices((d) => d.map((x) => (x.pub === pub && x.role === 'client' ? { ...x, [key]: on } : x)))
    } catch (e) {
      report(e)
    }
  }

  return (
    <div className="rp-section">
      <h4>Aparelhos pareados</h4>
      {failed && <p className="rp-error">Não foi possível ler os aparelhos pareados.</p>}
      {!failed && devices.length === 0 && <p className="rp-hint">Nenhum aparelho pareado.</p>}
      {devices.map((d) => (
        <div key={`${d.role}:${d.pub}`} className="rp-device">
          <div className="rp-device-main">
            <span className="rp-device-name">
              {d.os === 'phone' && <><OsIcon os="phone" /> </>}
              {d.name}
            </span>
            <span className="rp-device-sub">
              {roleLabel(d.role)} · {lastSeenLabel(d.lastSeen)}
            </span>
            {d.role === 'client' && d.os === 'phone' && (
              <>
                <label className="rp-check" title="Ver e controlar o navegador interno, com as sessões logadas nele">
                  <input type="checkbox" checked={d.browser} onChange={(e) => void allow('setBrowser', d.pub, e.target.checked)} />
                  Navegador
                </label>
                <label className="rp-check" title="Um shell completo nas pastas dos projetos">
                  <input type="checkbox" checked={d.terminal} onChange={(e) => void allow('setTerminal', d.pub, e.target.checked)} />
                  Terminal
                </label>
              </>
            )}
            {d.role === 'client' && d.os !== 'phone' && (
              <label className="rp-check" title="Disponível numa próxima fase">
                <input type="checkbox" checked={d.terminal} disabled />
                Terminal remoto (em breve)
              </label>
            )}
          </div>
          <button className="rp-link danger" onClick={() => void remove(d)}>
            Remover
          </button>
        </div>
      ))}
    </div>
  )
}
