import { useEffect, useState } from 'react'
import type { AppSettings } from '../../../shared/types.ts'
import type { MachineInfo } from '../../../shared/remote/machine.ts'
import { DEFAULT_REMOTE } from '../../../shared/remote/remote-settings.ts'
import { failedText, portFailed, type RemoteStatus } from '../../../shared/remote/status.ts'
import { RemoteMachineName } from './RemoteMachineName'
import { RemotePairing } from './RemotePairing'
import { RemoteNetwork } from './RemoteNetwork'
import { RemoteDevices } from './RemoteDevices'
import { RemoteGrants } from './RemoteGrants'
import { RemoteOpenPath } from './RemoteOpenPath'
import { api } from '../api'
import { report } from '../notice'
import { remoteLabel } from '../side-summary'
import { remoteFailed } from '../drawer-attention'
import { SideSection } from './SideSection'
import './machine.css'
import './remote-panel.css'

const TIP = 'Acesso remoto (rede local): deixa os aparelhos pareados verem e comandarem os projetos desta máquina; parear dois computadores liga isto nos dois. Só aceita aparelhos que você pareou'

/** What the server really does (the switch only says what was asked): asked again on a change and while on. */
function useRemoteStatus(enabled: boolean, port: number): RemoteStatus {
  const [status, setStatus] = useState<RemoteStatus>({ state: 'off' })
  useEffect(() => {
    let alive = true
    const load = () => void api.remote.status().then((s) => alive && setStatus(s)).catch(() => {})
    load()
    const t = enabled ? setInterval(load, 3000) : undefined
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [enabled, port])
  return status
}

/** Sidebar block "Acesso remoto": opens this machine to paired computers and manages the pairing. */
export function RemotePanel({ machine, settings }: { machine?: MachineInfo; settings?: AppSettings }) {
  const remote = { ...DEFAULT_REMOTE, ...settings?.remote }
  const status = useRemoteStatus(remote.enabled, remote.port)
  const failed = remoteFailed(remote.enabled, status)
  const dot = failed ? 'dot-err' : remote.enabled && status.state === 'on' ? 'dot-ok' : 'dot-off'
  const label = remoteLabel(remote.enabled, status.state)
  // off and on need no word (the switch and the green dot say it); anything else is spelled out
  const summary = remote.enabled && (
    <>
      {status.state !== 'on' && <span className="rp-state">{label}</span>}
      <span className={`dot ${dot}`} role="img" aria-label={label} />
    </>
  )
  const power = (
    <input
      type="checkbox"
      role="switch"
      className="rp-switch"
      aria-label="Acesso remoto (rede local)"
      title={TIP}
      checked={remote.enabled}
      onChange={(e) => void api.setSettings({ remote: { ...remote, enabled: e.target.checked } }).catch(report)}
    />
  )
  return (
    <SideSection id="remote" title="Acesso remoto" summary={summary} hint={failed && status.state === 'failed' ? portFailed(status.port) : `Acesso remoto: ${label}`} actions={power}>
      <div className="rp-body">
        {failed && status.state === 'failed' && <p className="rp-error">{failedText(status.port, status.error)}</p>}
        <RemoteMachineName machine={machine} />
        <RemotePairing />
        <RemoteNetwork />
        <RemoteDevices />
        <RemoteGrants />
        <RemoteOpenPath />
      </div>
    </SideSection>
  )
}
