// A computer's projects, with the other paired computers one tap away.
import { OsIcon } from '../components/MachineChip'
import { ProjectStatusDot } from '../components/ProjectStatusDot'
import type { HostLink } from './link.ts'
import type { Go } from './nav.ts'
import { activeProjects, sortThreads, waitingCount } from './thread-view.ts'
import { useLink } from './use-links.ts'
import { Header, MachineMarks, Offline, OS_NAME, Platform, StatusDot } from './ui.tsx'

const threadCount = (n: number): string => `${n} ${n === 1 ? 'thread' : 'threads'}`

function MachineChoice({ link, on, choose }: { link: HostLink; on: boolean; choose: () => void }) {
  const { machine } = useLink(link).host
  return (
    <button className={on ? 'on' : ''} aria-current={on ? 'page' : undefined} onClick={on ? undefined : choose}>
      <OsIcon os={machine.os} size={15} />
      <span className="m-switch-name">{machine.name || OS_NAME[machine.os]}</span>
      {link.status === 'online' ? <MachineMarks link={link} /> : <StatusDot link={link} />}
    </button>
  )
}

export function Projects({ link, links, go, onBack }: {
  link: HostLink; links: HostLink[]; go: Go; onBack: () => void
}) {
  const { machine } = link.host
  const projects = activeProjects(link.state?.projects ?? [])
  return (
    <>
      <Header title={machine.name} sub={<><Platform os={machine.os} /><StatusDot link={link} /></>} onBack={onBack}>
        <button className="m-btn small" onClick={() => go({ at: 'browser', id: machine.id })}>Navegador</button>
      </Header>
      {links.length > 1 && (
        <nav className="m-switch" aria-label="Computadores">
          {links.map(l => (
            <MachineChoice
              key={l.host.machine.id} link={l} on={l === link}
              choose={() => go({ at: 'machine', id: l.host.machine.id }, { replace: true })}
            />
          ))}
        </nav>
      )}
      <Offline link={link} />
      <div className="m-body">
        {link.state && projects.length === 0 && <p className="m-hint">Nenhum projeto disponível para o celular.</p>}
        {projects.map(p => (
          <button
            key={p.id} className={`m-row${waitingCount(p) > 0 ? ' waiting' : ''}`}
            onClick={() => go({ at: 'project', id: machine.id, projectId: p.id })}
          >
            <span className="m-row-mark"><ProjectStatusDot project={p} selected={false} /></span>
            <span className="m-row-text">
              <strong>{p.name}</strong>
              <span className="m-row-meta">
                <span className="m-hint">{threadCount(sortThreads(p.threads).length)}</span>
                {waitingCount(p) > 0 && <span className="m-badge">{waitingCount(p)} aguardando você</span>}
              </span>
            </span>
          </button>
        ))}
      </div>
    </>
  )
}
