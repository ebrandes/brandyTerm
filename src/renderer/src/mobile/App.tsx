// The phone page: pairing, then the paired computers and what is inside each.
import { useState } from 'react'
import { parsePhoneLink } from '../../../shared/remote/phone-link.ts'
import { AddMachine } from './AddMachine.tsx'
import { BrowserMirror } from './BrowserMirror.tsx'
import { Machines } from './Machines.tsx'
import { PairScreen } from './PairScreen.tsx'
import { ProjectView } from './ProjectView.tsx'
import { Projects } from './Projects.tsx'
import { TerminalView } from './TerminalView.tsx'
import { ThreadView } from './ThreadView.tsx'
import { loadHosts, removeHost, saveHost, type SavedHost } from './hosts-store.ts'
import { loadIdentity, phoneName } from './identity.ts'
import type { HostLink } from './link.ts'
import { useRoute, type Go, type Route } from './nav.ts'
import { useLink, useLinks } from './use-links.ts'
import { usePhoneTheme } from './use-phone-theme.ts'
import { useViewport } from './use-viewport.ts'
import { Header, Offline } from './ui.tsx'

/** every screen that belongs to one computer */
function Inside({ link, links, route, go }: {
  link: HostLink; links: HostLink[]; route: Exclude<Route, { at: 'home' | 'add' }>; go: Go
}) {
  useLink(link)
  const back = (): void => history.back()
  if (route.at === 'browser') return <BrowserMirror link={link} onBack={back} />
  if (route.at === 'machine') return <Projects link={link} links={links} go={go} onBack={back} />
  const project = link.state?.projects.find(p => p.id === route.projectId)
  const thread = route.at === 'thread' ? project?.threads.find(t => t.id === route.threadId) : undefined
  if (project && route.at === 'project') return <ProjectView key={project.id} link={link} project={project} go={go} onBack={back} />
  if (project && route.at === 'terminal') return <TerminalView link={link} project={project} onBack={back} />
  if (project && thread) {
    return <ThreadView key={thread.id} link={link} project={project} thread={thread} go={go} onBack={back} />
  }
  return (
    <>
      <Header title={link.host.machine.name} onBack={back} />
      <Offline link={link} />
      <p className="m-body">{link.state ? 'Isto não está mais disponível no computador.' : 'Carregando…'}</p>
    </>
  )
}

export function App() {
  const [identity] = useState(() => loadIdentity(localStorage, phoneName(navigator.userAgent)))
  const [hosts, setHosts] = useState(() => loadHosts(localStorage))
  const [pairing, setPairing] = useState(() => parsePhoneLink(location.hash))
  const [route, go] = useRoute()
  const links = useLinks(hosts, identity)
  usePhoneTheme(links, 'id' in route ? route.id : undefined)
  useViewport()

  const keep = (host: SavedHost): void => {
    saveHost(localStorage, host)
    setHosts(loadHosts(localStorage))
  }
  const forget = (machineId: string): void => {
    removeHost(localStorage, machineId)
    setHosts(loadHosts(localStorage))
  }
  /** the code in the address is single use: it leaves the address bar and the history */
  const donePairing = (): void => {
    history.replaceState(history.state, '', location.pathname)
    setPairing(null)
  }

  if (pairing) {
    return (
      <PairScreen
        identity={identity} link={pairing} onCancel={donePairing}
        onPaired={host => {
          keep(host)
          donePairing()
          go({ at: 'machine', id: host.machine.id })
        }}
      />
    )
  }
  if (route.at === 'add') {
    return <AddMachine identity={identity} links={links} onBack={() => history.back()} onPaired={host => { keep(host); history.back() }} />
  }
  const link = route.at === 'home' ? undefined : links.find(l => l.host.machine.id === route.id)
  if (route.at !== 'home' && link) return <Inside key={link.host.machine.id} link={link} links={links} route={route} go={go} />
  return <Machines links={links} go={go} onForget={forget} />
}
