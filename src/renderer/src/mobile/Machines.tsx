// The paired computers, each with its name and platform.
import { OsIcon } from '../components/MachineChip'
import { installHint, isStandalone } from './install-hint.ts'
import type { HostLink } from './link.ts'
import type { Go } from './nav.ts'
import { Spinner } from './Status.tsx'
import { machineMarks } from './thread-view.ts'
import { useLink } from './use-links.ts'
import { Header, Platform, StatusDot } from './ui.tsx'

function MachineCard({ link, go, onForget }: { link: HostLink; go: Go; onForget: (machineId: string) => void }) {
  const { machine } = useLink(link).host
  const { running, waiting } = machineMarks(link.state?.projects ?? [])
  const forget = (): void => {
    const ok = window.confirm(
      `Tirar “${machine.name}” deste celular? Para cortar o acesso de vez, remova o celular também no computador.`
    )
    if (ok) onForget(machine.id)
  }
  return (
    <div className="m-card">
      <button className={`m-row${waiting > 0 ? ' waiting' : ''}`} onClick={() => go({ at: 'machine', id: machine.id })}>
        <span className="m-row-icon"><OsIcon os={machine.os} size={20} /></span>
        <span className="m-row-text">
          <strong>{machine.name}</strong>
          <span className="m-row-meta">
            <Platform os={machine.os} />
            <StatusDot link={link} />
            {running && <Spinner />}
            {waiting > 0 && <span className="m-badge">{waiting} aguardando você</span>}
          </span>
        </span>
      </button>
      <button className="m-btn link danger" onClick={forget}>Tirar deste celular</button>
    </div>
  )
}

export function Machines({ links, go, onForget }: {
  links: HostLink[]; go: Go; onForget: (machineId: string) => void
}) {
  const hint = installHint(navigator.userAgent, isStandalone())
  return (
    <>
      <Header title="Computadores" />
      <div className="m-body">
        {links.length === 0 && (
          <>
            <p>No computador, abra “Acesso remoto”, clique em “Parear celular” e leia o QR code com a câmera.</p>
            <p>
              No app da tela de início, ou sem QR code: clique em “Parear novo aparelho” no computador e use o código
              de 16 caracteres.
            </p>
            <button className="m-btn primary" onClick={() => go({ at: 'add' })}>Parear com código</button>
          </>
        )}
        {links.map(link => <MachineCard key={link.host.machine.id} link={link} go={go} onForget={onForget} />)}
        {links.length > 0 && <button className="m-btn" onClick={() => go({ at: 'add' })}>Adicionar computador</button>}
        {hint && <p className="m-hint">{hint}</p>}
      </div>
    </>
  )
}
