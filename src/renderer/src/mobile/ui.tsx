// Small pieces every screen uses.
import { useState, type ReactNode } from 'react'
import { OsIcon } from '../components/MachineChip'
import type { MachineOs } from '../../../shared/remote/machine.ts'
import { HINT_AFTER, type HostLink, type LinkStatus } from './link.ts'
import { Spinner } from './Status.tsx'
import { machineMarks } from './thread-view.ts'

export const OS_NAME: Record<MachineOs, string> = { mac: 'Mac', windows: 'Windows', linux: 'Linux' }

const STATUS: Record<LinkStatus, string> = {
  connecting: 'conectando…',
  online: 'conectado',
  offline: 'sem conexão',
  removed: 'este celular foi removido'
}

export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e))

export function Platform({ os }: { os: MachineOs }) {
  return <span className="m-os"><OsIcon os={os} size={13} /> {OS_NAME[os]}</span>
}

export function StatusDot({ link }: { link: HostLink }) {
  return <span className={`m-status ${link.status}`}>{STATUS[link.status]}</span>
}

/** at a glance: something running on that computer, and how many things wait for you there */
export function MachineMarks({ link }: { link: HostLink }) {
  const { running, waiting } = machineMarks(link.state?.projects ?? [])
  return (
    <>
      {running && <Spinner />}
      {waiting > 0 && <span className="m-badge" aria-label={`${waiting} aguardando você`}>{waiting}</span>}
    </>
  )
}

export function Header({ title, sub, onBack, children }: {
  title: string; sub?: ReactNode; onBack?: () => void; children?: ReactNode
}) {
  return (
    <header className="m-header">
      {onBack && <button className="m-back" onClick={onBack} aria-label="Voltar">‹</button>}
      <div className="m-header-text">
        <h1>{title}</h1>
        {sub && <div className="m-sub">{sub}</div>}
      </div>
      {children}
    </header>
  )
}

/** why a computer is not answering, and what to do */
export function Offline({ link }: { link: HostLink }) {
  if (link.status === 'online') return null
  return (
    <div className="m-banner">
      <StatusDot link={link} />
      {link.status === 'removed' && <p>Para voltar a usar, pareie de novo no computador.</p>}
      {link.status === 'offline' && (
        <>
          <button className="m-btn small" onClick={() => link.retryNow()}>Tentar agora</button>
          {link.failures >= HINT_AFTER && (
            <p>
              Confira se o computador está ligado, na mesma rede e com o acesso remoto ativo. Se ele removeu este
              celular, pareie de novo.
            </p>
          )}
        </>
      )}
    </div>
  )
}

/** runs a call, keeping the button disabled meanwhile and showing why it failed */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (fn: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true)
    setError('')
    try {
      await fn()
      return true
    } catch (e) {
      setError(messageOf(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}
