import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MAX_FILES, type AppState } from './types'
import { Chat } from './components/Chat'
import { GeneralChat } from './components/GeneralChat'
import { Overview } from './components/Overview'
import { Rail } from './components/Rail'
import { Drawer } from './components/Drawer'
import { Board } from './components/Board'
import { upload } from './attach'
import { useDraftFiles } from './useDraftFiles'
import { useModelChoice } from './useModelChoice'
import { useResizablePanel } from './useResizablePanel'
import { useLastSeen } from './useLastSeen'
import { ResizeHandle } from './components/ResizeHandle'
import { Logo } from './components/Logo'
import { ArtifactViewer } from './components/ArtifactViewer'
import { RemoteViewHost } from './components/RemoteViewHost'
import { closeArtifact, useArtifact } from './artifacts'
import { useNotifications } from './useNotifications'
import { useShell } from './useShell'
import { useMenuCommands } from './useMenuCommands'
import { railItems } from './rail-items'
import { api } from './api'
import { Perf, countRender } from './perf'
import { ApplyItems } from './apply-items'
import { Notice } from './components/Notice'
import { useRemoteHosts } from './useRemoteHosts'
import { useThreadActions } from './useThreadActions'
import { openedIn, showThread, type Opened } from './thread-selection'
import { reuse } from './reuse-state'
import { groupProjects, showGroups, showRemoteToggle } from './machine-groups'
import { report } from './notice'
import { RemoteFolderHost } from './components/RemoteFolderHost'
import { ProjectDialogs } from './components/ProjectDialogs'
import { SettingsModal } from './components/SettingsModal'
import { syncTheme } from './theme'
import type { ProjectAsk } from './components/project-menu-items'

const NO_AGENTS: AppState['agents'] = []
const PANEL = { storageKey: 'brandy:overview-width', defaultWidth: 420, minWidth: 280, maxRatio: 0.5 }

export function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  // the general chat replaces the project's conversation and panel
  const [general, setGeneral] = useState(false)
  const [opened, setOpened] = useState<Opened>()
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const files = useDraftFiles()
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string>()
  const [ask, setAsk] = useState<{ kind: ProjectAsk; id: string } | null>(null)
  const closeAsk = useCallback(() => setAsk(null), [])
  const openAsk = useCallback((kind: ProjectAsk, id: string) => setAsk({ kind, id }), [])
  const [board, setBoard] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const openSettings = useCallback(() => setSettingsOpen(true), [])
  const closeSettings = useCallback(() => setSettingsOpen(false), [])
  const [terminals, setTerminals] = useState<Record<string, boolean>>({})
  const toggleTerminal = useCallback((id: string) => setTerminals((t) => ({ ...t, [id]: !t[id] })), [])
  const hosts = useRemoteHosts()
  const artifact = useArtifact()
  // a notification can lead to an archived project, which the list does not show
  const [revealed, setRevealed] = useState<string>()
  const closeBoard = useCallback(() => setBoard(false), [])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === '`' && activeRef.current) {
        e.preventDefault()
        toggleTerminal(activeRef.current)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  // a "Rodar" button in a message opens that project's terminal
  useEffect(() => {
    const open = (e: Event) => {
      const id = (e as CustomEvent<{ projectId: string }>).detail.projectId
      setTerminals((t) => ({ ...t, [id]: true }))
    }
    window.addEventListener('brandy:terminal', open)
    return () => window.removeEventListener('brandy:terminal', open)
  }, [])
  const panel = useResizablePanel(PANEL)
  const shell = useShell(state)
  const activeRef = useRef<string | null>(null)

  useEffect(() => {
    let alive = true
    // what did not change keeps its old object, so memoized parts of the screen are left alone
    const apply = (s: AppState) => setState((prev) => reuse(prev, s))
    void api.getState().then((s) => alive && apply(s))
    const off = api.onState((s) => {
      countRender('push')
      apply(s)
    })
    return () => {
      alive = false
      off()
    }
  }, [])

  // the theme also lives in settings.json: a hand edit or an import changes the screen
  const savedTheme = state?.settings?.theme
  const hasSettings = !!state?.settings
  useEffect(() => {
    if (hasSettings) syncTheme(savedTheme)
  }, [hasSettings, savedTheme])

  const lastId = state?.settings?.lastProjectId
  // an archived project leaves the list, so it is not the one shown (unless every project is archived)
  const listed = state?.projects.filter((p) => !p.archivedAt) ?? []
  const project = (activeId === revealed ? state?.projects.find((p) => p.id === revealed) : undefined)
    ?? listed.find((p) => p.id === (activeId ?? lastId)) ?? listed[0]
    ?? state?.projects.find((p) => p.id === (activeId ?? lastId)) ?? state?.projects[0]
  // reopen on the project used last
  useEffect(() => {
    if (project && project.id !== lastId) void api.setSettings({ lastProjectId: project.id })
  }, [project?.id, lastId])
  useLastSeen(general ? undefined : project?.id)
  // only an archived project needs revealing: otherwise drop it, so archiving it later still leaves it
  const revealedIsListed = listed.some((p) => p.id === revealed)
  useEffect(() => {
    if (revealedIsListed) setRevealed(undefined)
  }, [revealedIsListed])
  activeRef.current = project && !project.demo && !general ? project.id : null
  const actions = useThreadActions(project?.id ?? '', setOpened)
  const threadId = project ? openedIn(opened, project.id) : undefined
  const thread = project?.threads.find((t) => t.id === threadId)
  const draftKey = project ? `${project.id}:${thread?.id ?? 'main'}` : ''
  /** a click on a project always lands on its coordinator */
  const selectProject = (id: string) => {
    setGeneral(false)
    setActiveId(id)
    setOpened(showThread(id))
  }
  const openThread = (projectId: string, id: string | undefined) => {
    setBoard(false)
    selectProject(projectId)
    setOpened(showThread(projectId, id))
  }
  /** also reaches an archived project, which the list does not show */
  const goTo = (projectId: string, id?: string) => {
    closeArtifact()
    setRevealed(projectId)
    openThread(projectId, id)
  }
  useNotifications(project && !general && !board && !artifact ? { projectId: project.id, threadId: thread?.id } : null, (target) =>
    goTo(target.projectId, target.threadId))

  const pending = files.get(draftKey)
  const model = useModelChoice(draftKey, project, thread, state?.agents ?? NO_AGENTS)
  const send = useCallback(async () => {
    if (!project) return
    const text = (drafts[draftKey] ?? '').trim()
    if (!text && !pending.length) return
    if (pending.length > MAX_FILES) return setSendError(`Envie no máximo ${MAX_FILES} arquivos por mensagem.`)
    // the selector's choice goes in as the prefix; a bad one is refused here, with the draft kept
    const out = model.compose(text, pending.length > 0)
    if (out.error) return setSendError(out.error)
    setSending(true)
    setSendError(undefined)
    try {
      const attachments = pending.length ? await upload(project.id, pending) : undefined
      // only what was sent leaves the composer: text typed or files added during the upload stay
      setDrafts((d) => ((d[draftKey] ?? '').trim() === text ? { ...d, [draftKey]: '' } : d))
      for (const f of pending) files.remove(draftKey, f.key)
      await api.send({ projectId: project.id, text: out.text, threadId: thread?.id, attachments })
      model.sent(text, out.text)
    } catch (e) {
      setSendError(String((e as Error).message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setSending(false)
    }
  }, [project, drafts, draftKey, thread?.id, pending, files, model])

  /** machineId: a folder of that paired machine (picker); none: this machine's own dialog */
  const openFolder = async (machineId?: string) => {
    const id = await api.openFolder(machineId)
    if (id) selectProject(id)
  }

  useMenuCommands({
    open: shell.drawer.open,
    toggle: shell.drawer.toggle,
    general: () => setGeneral(true),
    openFolder: () => void openFolder(),
    settings: openSettings
  })

  const askProject = ask ? state?.projects.find((p) => p.id === ask.id) : undefined
  const connectorNames = useMemo(
    () => Object.fromEntries((state?.connectors?.list ?? []).map((c) => [c.id, c.name])),
    [state?.connectors?.list]
  )
  const groups = state ? groupProjects(listed.length ? state.projects.filter((p) => !p.archivedAt) : [], hosts, state.machine) : []
  // an archived project opened from a notification stays in the rail while it is the one shown
  const shownArchived = project?.archivedAt && project.id === revealed ? project.id : undefined
  const items = !state ? [] : railItems(
    shownArchived ? groupProjects(state.projects.filter((p) => !p.archivedAt || p.id === shownArchived), hosts, state.machine) : groups,
    shownArchived
  )
  if (!state) return <div className="app" />
  const showRemote = showRemoteToggle(state.settings?.remote?.enabled === true, groups)
  if (!project && !general) {
    return (
      <div className="app empty-app">
        <div className="titlebar" />
        <div className="empty-hero">
          <Logo className="hero-logo" />
          <p>Abra uma pasta para começar um projeto.</p>
          <button className="primary" onClick={() => void openFolder()}>Abrir pasta</button>
          <button className="gen-secondary" onClick={() => setGeneral(true)}>Abrir o chat geral</button>
        </div>
      </div>
    )
  }

  return (
    <ApplyItems.Provider value={state.applyQueue?.items}>
      <div className="app" style={{ ['--panel-w' as string]: `${panel.width}px` }}>
        <div className="titlebar" />
        <Perf id="Rail"><Rail
          items={items}
          remotes={groups.filter((g) => !g.local && g.online).map((g) => ({ id: g.id, name: g.name }))}
          generalActive={general}
          activeId={general ? '' : project?.id ?? ''}
          lastSeen={state.settings?.lastSeen}
          onGeneral={() => setGeneral(true)}
          onSelect={selectProject}
          onOpen={(machineId) => void openFolder(machineId)}
          onAsk={openAsk}
          onSettings={openSettings}
          drawer={shell.drawer}
          attention={shell.flagged}
          applyCount={state.applyQueue?.items.length ?? 0}
          account={state.accounts}
          memory={state.memory}
          projects={state.projects}
        /></Perf>
        {general || !project ? (
          <GeneralChat
            chat={state.general}
            agents={state.agents}
            projects={state.projects}
            draft={drafts.general ?? ''}
            onDraft={(t) => setDrafts((d) => ({ ...d, general: t }))}
            onOpenProject={(id) => goTo(id)}
          />
        ) : <>
        <Perf id="Chat"><Chat
          project={project}
          thread={thread}
          draft={drafts[draftKey] ?? ''}
          onDraft={(t) => setDrafts((d) => ({ ...d, [draftKey]: t }))}
          files={pending}
          onAddFiles={(f) => void files.add(draftKey, f)}
          onRemoveFile={(k) => files.remove(draftKey, k)}
          onMarked={(k, blob, marks, original) => files.mark(draftKey, k, blob, marks, original)}
          sending={sending}
          sendError={sendError}
          model={model.picker}
          onSend={() => void send()}
          onBack={() => setOpened(undefined)}
          terminalOpen={!!terminals[project.id]}
          onToggleTerminal={() => toggleTerminal(project.id)}
          onOpenThread={actions.open}
          showMachine={showGroups(groups)}
          connectorNames={connectorNames}
          onCancelThread={actions.cancel}
          loadout={state}
        /></Perf>
        <ResizeHandle handle={panel.handleProps} dragging={panel.dragging} label="Redimensionar a visão do projeto" controls="overview" />
        <Perf id="Overview"><Overview
          project={project}
          allowAllThreads={!!state.settings?.allowAllThreads}
          onSettings={openSettings}
          selectedId={thread?.id}
          onSelect={actions.toggle}
          onCancel={actions.cancel}
          onBoard={() => setBoard(true)}
        /></Perf>
        </>}
        <Drawer state={state} project={project} general={general} drawer={shell.drawer} flagged={shell.flagged} remote={shell.remote} />
        <ProjectDialogs ask={ask && askProject ? { kind: ask.kind, project: askProject } : null} onClose={closeAsk} />
        {board && project && (
          <Board
            projects={state.projects}
            currentId={project.id}
            onClose={closeBoard}
            onOpenThread={openThread}
          />
        )}
        <ArtifactViewer projects={state.projects} />
        <RemoteViewHost />
        {settingsOpen && project && createPortal(
          <SettingsModal project={project} settings={state.settings} showRemote={showRemote} onClose={closeSettings} />,
          document.body
        )}
        <RemoteFolderHost />
        <Notice />
      </div>
    </ApplyItems.Provider>
  )
}
