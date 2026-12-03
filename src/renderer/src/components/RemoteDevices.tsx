import { useEffect, useState } from 'react'
import type { TrustedDevice } from '../../../shared/remote/machine.ts'
import { deviceLink } from '../machine-groups'
import { api } from '../api'
import { report } from '../notice'
import { RemoteDeviceRow } from './RemoteDeviceRow'
import { RemoteList } from './RemoteList'
import { useRemoteHosts } from './use-remote-hosts'

const TERMINAL_WARNING =
  'Liberar o terminal dá a este celular um shell completo neste computador, sem pedir aprovação a cada comando. Ele alcança qualquer arquivo seu, inclusive pastas escondidas do acesso remoto. Liberar?'

/** "Aparelhos pareados": who controls this machine and whom it controls. */
export function RemoteDevices() {
  const [devices, setDevices] = useState<TrustedDevice[]>([])
  const [failed, setFailed] = useState(false)
  const hosts = useRemoteHosts()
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

  const groups = (['client', 'host'] as const)
    .map((role) => ({ role, list: devices.filter((d) => d.role === role) }))
    .filter((g) => g.list.length)
  return (
    <RemoteList title="Pareados" tip="Aparelhos pareados" count={devices.length} error={failed ? 'Não foi possível ler os aparelhos pareados.' : undefined}>
      {groups.map((g) => (
        <div key={g.role}>
          <h5 className="rp-group">{g.role === 'client' ? 'Controlam esta máquina' : 'Esta máquina controla'}</h5>
          {g.list.map((d) => (
            <RemoteDeviceRow key={d.pub} device={d} link={deviceLink(d, hosts)} onAllow={(set, on) => void allow(set, d.pub, on)} onRemove={() => void remove(d)} />
          ))}
        </div>
      ))}
    </RemoteList>
  )
}
