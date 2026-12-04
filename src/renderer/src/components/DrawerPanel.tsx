import { useState } from 'react'
import type { AppState, Project } from '../types'
import type { SectionId } from '../../../shared/drawer-sections.ts'
import type { RemoteStatus } from '../../../shared/remote/status.ts'
import { DEFAULT_LIBRARY } from '../../../shared/skills.ts'
import { AgentsSection } from './AgentsSection'
import { ConnectorsSection } from '../connectors/ConnectorsSection'
import { ProjectSkillsPanel } from './ProjectSkillsPanel'
import { UserPluginsPanel } from './UserPluginsPanel'
import { PluginSection } from '../plugins/PluginSection'
import { PluginRow } from '../plugins/PluginRow'
import { ApplyQueuePanel } from './ApplyQueuePanel'
import { ArchivedProjects } from './ArchivedProjects'
import { RemotePanel } from './RemotePanel'
import { AccountsPanel } from './AccountsPanel'
import { UsageReportButton } from './UsageReport'

interface Props {
  section: SectionId
  state: AppState
  /** the project in view; undefined while the general chat is open */
  viewed?: Project
  /** the remote server's live status (App asks for it once) */
  remote: RemoteStatus
}

const empty = (text: string) => <p className="drawer-empty">{text}</p>

/** The panel of one drawer section: today's sidebar panels, the same props the sidebar gives them. */
export function DrawerPanel({ section, state, viewed, remote }: Props) {
  const [openPlugin, setOpenPlugin] = useState<string | null>(null)
  const viewing = viewed?.machine?.remote ? viewed.machine : undefined
  const added = state.userPlugins?.list.filter((p) => p.added) ?? []
  switch (section) {
    case 'agentes':
      return <AgentsSection agents={state.agents} machine={state.machine} viewing={viewing} />
    case 'conectores':
      return <ConnectorsSection state={state.connectors} projects={state.projects} active={viewed} viewing={viewing} />
    case 'skills': {
      const skills = viewed?.path ? state.projectSkills?.[viewed.id] : undefined
      if (skills && viewed) {
        return (
          <ProjectSkillsPanel
            view={skills}
            added={added.map((p) => p.id)}
            projectId={viewed.id}
            projectName={viewed.name}
            library={state.settings?.skillsLibrary ?? DEFAULT_LIBRARY}
            remote={!!viewed.machine?.remote}
          />
        )
      }
      return state.userPlugins ? <UserPluginsPanel state={state.userPlugins} /> : empty('Carregando os plugins…')
    }
    case 'plugins':
    case 'ferramentas': {
      const kind = section === 'plugins' ? 'plugin' : 'tool'
      const list = state.plugins.filter((p) => (p.kind ?? 'plugin') === kind)
      return (
        <PluginSection kind={kind} builtIn={list.length} added={added} projectId={viewed?.id}>
          {list.map((p) => (
            <PluginRow
              key={p.id}
              plugin={p}
              open={openPlugin === p.id}
              onToggle={() => setOpenPlugin(openPlugin === p.id ? null : p.id)}
            />
          ))}
        </PluginSection>
      )
    }
    case 'fila':
      if (!state.applyQueue?.items.length) return empty('Nada esperando para aplicar.')
      return <ApplyQueuePanel queue={state.applyQueue} projects={state.projects} />
    case 'arquivados': {
      const archived = state.projects.filter((p) => p.archivedAt)
      return archived.length ? <ArchivedProjects projects={archived} /> : empty('Nenhum projeto arquivado.')
    }
    case 'remoto':
      return <RemotePanel machine={state.machine} settings={state.settings} status={remote} />
    case 'conta':
      return (
        <>
          {state.accounts && <AccountsPanel state={state.accounts} />}
          <UsageReportButton />
        </>
      )
  }
}
