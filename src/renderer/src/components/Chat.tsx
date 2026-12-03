import { useState } from 'react'
import { ArrowLeft, Loader2, Paperclip, SquareTerminal } from 'lucide-react'
import type { Project, Thread } from '../types'
import { MessageView } from './MessageView'
import { TerminalPanel } from './TerminalPanel'
import { Composer } from './Composer'
import { ModelPicker, type ModelPickerProps } from './ModelPicker'
import { ArtifactCards } from './ArtifactCards'
import { MediaStrip } from './MediaStrip'
import { threadMedia } from '../media-items'
import { filesOf, type PendingFile } from '../attach'
import { isFileDrag, leftDropZone } from '../dropped-files.ts'
import { ThreadAttention } from './ThreadAttention'
import { ThreadReportButton } from './ThreadReportButton'
import { ThreadMetaChips } from './ThreadMetaChips'
import { MachineChip } from './MachineChip'
import { terminalAccess } from '../machine-groups'
import { QueuedMessages } from './QueuedMessages'
import { RunPanel } from './RunPanel'
import { panelAnchor } from '../run-progress'
import { api } from '../api'
import { report } from '../notice'
import { useMessageWindow } from '../useMessageWindow'
import { useFollowScroll } from '../useFollowScroll'
import { conversationNews } from '../conversation-news'
import { ChatScroll } from './ChatScroll'
import type { LoadoutSource } from '../../../shared/thread-loadout'

interface Props {
  project: Project
  thread?: Thread
  draft: string
  onDraft: (text: string) => void
  files: PendingFile[]
  onAddFiles: (files: File[]) => void
  onRemoveFile: (key: string) => void
  onMarked: (key: string, blob: Blob, marks: NonNullable<PendingFile['marks']>, original: Blob) => void
  sending: boolean
  sendError?: string
  /** what the model selector of this box shows and changes */
  model?: ModelPickerProps
  onSend: () => void
  onBack: () => void
  terminalOpen: boolean
  onToggleTerminal: () => void
  onOpenThread: (threadId: string) => void
  /** another machine is paired or visible: conversations say which one they run on */
  showMachine?: boolean
  /** connector id -> name, so saved permissions read `Railway · get_logs` */
  connectorNames?: Record<string, string>
  /** the same cancel as the overview card */
  onCancelThread: (threadId: string) => void
  /** what the app has loaded, to say what this thread has at hand */
  loadout?: LoadoutSource
}

export function Chat(props: Props) {
  const { project, thread, onBack, terminalOpen, onToggleTerminal, onOpenThread } = props
  const term = terminalAccess(project)
  const canTerminal = term === 'local'
  const [dropping, setDropping] = useState(false)
  const [openSteps, setOpenSteps] = useState<Record<string, boolean>>({})
  const messages = thread ? thread.messages : project.messages
  const conversation = `${project.id}:${thread?.id ?? 'main'}`
  const follow = useFollowScroll(conversation, conversationNews(messages, thread))
  const { hidden, more } = useMessageWindow(conversation, messages.length, follow.box)

  const media = thread && !project.demo ? threadMedia(project.id, thread) : []

  const panelAt = thread ? panelAnchor(messages, thread.state === 'running') : -1
  const runPanel = thread && (
    <RunPanel
      t={thread}
      projectId={project.id}
      stepsOpen={!!openSteps[thread.id]}
      onToggleSteps={() => setOpenSteps((s) => ({ ...s, [thread.id]: !s[thread.id] }))}
      onCancel={project.demo ? undefined : props.onCancelThread}
    />
  )

  const offline = project.machine?.online === false ? `${project.machine.name} está offline` : undefined
  // the message box only stops what is running; the thread panel's button also covers queued and waiting threads
  const stop = project.demo || offline
    ? undefined
    : thread
      ? thread.state === 'running' ? { id: thread.id, label: 'a thread', run: () => props.onCancelThread(thread.id) } : undefined
      : project.busy ? { id: `coord:${project.id}`, label: 'o coordenador', run: () => void api.cancelCoordinator({ projectId: project.id }).catch(report) } : undefined
  const target = thread ? `a thread “${thread.title}”` : `o coordenador do ${project.name}`

  return (
    <main
      className={`chat${dropping ? ' dropping' : ''}`}
      onDragOver={(e) => {
        if (offline || !isFileDrag(e.dataTransfer)) return
        e.preventDefault()
        setDropping(true)
      }}
      onDragLeave={(e) => leftDropZone(e.currentTarget, e.relatedTarget as Node | null) && setDropping(false)}
      onDrop={(e) => {
        setDropping(false)
        const f = filesOf(e.dataTransfer)
        if (!f.length) return
        e.preventDefault()
        if (offline) return
        props.onAddFiles(f)
      }}
    >
      {dropping && (
        <div className="drop-hint" aria-hidden>
          <Paperclip size={22} /> Solte para anexar
        </div>
      )}
      <header className="chat-header">
        {term === 'remote' && (
          <button
            className="icon-btn term-toggle soon"
            aria-disabled="true"
            aria-label="Terminal remoto (em breve)"
            title="Terminal remoto (em breve)"
          >
            <SquareTerminal size={17} />
          </button>
        )}
        {canTerminal && (
          <button
            className={`icon-btn term-toggle${terminalOpen ? ' on' : ''}`}
            onClick={onToggleTerminal}
            aria-label={terminalOpen ? 'Esconder terminal' : 'Abrir terminal'}
            aria-pressed={terminalOpen}
            title={`Terminal na pasta do projeto (⌃\`)`}
          >
            <SquareTerminal size={17} />
          </button>
        )}
        {thread ? (
          <>
            <button className="back" onClick={onBack}>
              <ArrowLeft size={13} /> Coordenador
            </button>
            <h1>{thread.title}<MachineChip machine={props.showMachine ? project.machine : undefined} /></h1>
            <ThreadMetaChips thread={thread} project={project} connectorNames={props.connectorNames} loadout={props.loadout} />
          </>
        ) : (
          <>
            <h1>{project.name}<MachineChip machine={props.showMachine ? project.machine : undefined} /></h1>
            <p>Terminal do coordenador{project.path ? ` · ${project.path}` : ''}</p>
          </>
        )}
      </header>

      <ChatScroll follow={follow}>
        {messages.length === 0 && (
          <p className="empty">Nenhum pedido ainda. Descreva o que o coordenador deve fazer em {project.name}.</p>
        )}
        {hidden > 0 && (
          <button className="show-earlier" onClick={more}>
            Mostrar anteriores ({hidden})
          </button>
        )}
        {/* the panel of a request older than the window stays on screen, above it */}
        {panelAt >= 0 && panelAt < hidden && runPanel}
        {messages.slice(hidden).map((m, i) => (
          <div key={m.id} className="row">
            <MessageView m={m} agent={thread?.agent} thread={thread} project={project} onOpenThread={onOpenThread} />
            {hidden + i === panelAt && runPanel}
          </div>
        ))}
        {thread && media.length > 0 && (
          <div className="pad">
            <MediaStrip key={thread.id} projectId={project.id} threadId={thread.id} items={media} />
          </div>
        )}
        {thread && !project.demo && project.path && thread.files?.length ? (
          <div className="pad">
            <ArtifactCards projectId={project.id} files={thread.files} />
          </div>
        ) : null}
        {thread && <ThreadAttention t={thread} projectId={project.id} machine={project.machine} onOpenThread={onOpenThread} />}
        {thread && !project.demo && <ThreadReportButton key={`${thread.id}:${thread.runAt}`} t={thread} projectId={project.id} />}
        {!thread && project.busy && (
          <div className="working pad">
            <Loader2 size={14} className="spin" /> O coordenador está pensando…
          </div>
        )}
      </ChatScroll>

      <QueuedMessages projectId={project.id} threadId={thread?.id} items={thread ? thread.queued : project.queued} running={thread?.state === 'running'} model={props.model} />
      <Composer
        projectId={project.id}
        target={target}
        draft={props.draft}
        onDraft={props.onDraft}
        files={props.files}
        onAddFiles={props.onAddFiles}
        onRemoveFile={props.onRemoveFile}
        onMarked={props.onMarked}
        sending={props.sending}
        error={props.sendError}
        onSend={() => {
          follow.toEnd()
          props.onSend()
        }}
        offline={offline}
        picker={props.model && !project.demo && !offline ? <ModelPicker key={conversation} {...props.model} /> : undefined}
        stop={offline ? undefined : stop}
        panels={props.loadout && { source: props.loadout, project, agent: thread?.agent ?? project.coordinator.agent, threadId: thread?.id }}
      />
      {canTerminal && terminalOpen && <TerminalPanel projectId={project.id} path={project.path} onClose={onToggleTerminal} />}
    </main>
  )
}
