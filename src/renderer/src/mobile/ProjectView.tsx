// Inside a project: the threads, the coordinator chat and the processes.
import { useState } from 'react'
import type { Project } from '../../../shared/types.ts'
import { Composer } from './Composer.tsx'
import { Messages } from './Messages.tsx'
import { Processes } from './Processes.tsx'
import type { HostLink } from './link.ts'
import type { Go } from './nav.ts'
import { Scroller } from './Scroller.tsx'
import { Spinner, ThreadMark } from './Status.tsx'
import { needsYou, sortThreads, stateLabel } from './thread-view.ts'
import { Header, Offline, Platform } from './ui.tsx'

const TABS = { threads: 'Threads', chat: 'Coordenador', processes: 'Processos' } as const
type Tab = keyof typeof TABS

export function ProjectView({ link, project, go, onBack }: {
  link: HostLink; project: Project; go: Go; onBack: () => void
}) {
  // kept in the history entry, so coming back from a thread lands on the same tab
  const [tab, setTab] = useState<Tab>(() => (history.state as { tab?: Tab } | null)?.tab ?? 'threads')
  const choose = (next: Tab): void => {
    history.replaceState({ ...(history.state as object), tab: next }, '')
    setTab(next)
  }
  const id = link.host.machine.id
  const openThread = (threadId: string): void => go({ at: 'thread', id, projectId: project.id, threadId })
  return (
    <>
      <Header
        title={project.name} onBack={onBack}
        sub={<><Platform os={link.host.machine.os} /><span className="m-crumb">{link.host.machine.name}</span></>}
      >
        <button className="m-btn small" onClick={() => go({ at: 'terminal', id, projectId: project.id })}>Terminal</button>
        <button className="m-btn small" onClick={() => go({ at: 'browser', id })}>Navegador</button>
      </Header>
      <Offline link={link} />
      <nav className="m-tabs">
        {(Object.keys(TABS) as Tab[]).map(t => (
          <button key={t} className={t === tab ? 'on' : ''} onClick={() => choose(t)}>{TABS[t]}</button>
        ))}
      </nav>
      <Scroller key={tab} follow={tab === 'chat'}>
        {tab === 'threads' && sortThreads(project.threads).map(t => (
          <button key={t.id} className={`m-row${needsYou(t) ? ' waiting' : ''}`} onClick={() => openThread(t.id)}>
            <span className="m-row-mark"><ThreadMark thread={t} /></span>
            <span className="m-row-text">
              <strong>{t.title}</strong>
              <span className="m-row-meta">
                <span className={needsYou(t) ? 'm-badge' : 'm-hint'}>{stateLabel(t)}</span>
              </span>
            </span>
          </button>
        ))}
        {tab === 'chat' && <Messages messages={project.messages} openThread={openThread} />}
        {tab === 'chat' && project.busy && <p className="m-working"><Spinner />O coordenador está respondendo…</p>}
        {tab === 'processes' && <Processes link={link} project={project} />}
      </Scroller>
      {tab === 'chat' && (
        <Composer
          placeholder="Mensagem para o coordenador" disabled={link.status !== 'online'}
          send={text => link.request('chat:send', { projectId: project.id, text })}
        />
      )}
    </>
  )
}
