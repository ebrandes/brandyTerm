import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Loader2, Paperclip, SquareTerminal } from 'lucide-react'
import type { Project, Thread } from '../types'
import { MessageView } from './MessageView'
import { TerminalPanel } from './TerminalPanel'
import { Composer } from './Composer'
import { ArtifactCards } from './ArtifactCards'
import { filesOf, type PendingFile } from '../attach'
import { ThreadAttention } from './ThreadAttention'
import { ThreadReportButton } from './ThreadReportButton'
import { ThreadMetaChips } from './ThreadMetaChips'
import { MachineChip } from './MachineChip'
import { terminalAccess } from '../machine-groups'
import { QueuedMessages } from './QueuedMessages'
import { RunPanel } from './RunPanel'
import { panelAnchor } from '../run-progress'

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
  onSend: () => void
  onBack: () => void
  terminalOpen: boolean
  onToggleTerminal: () => void
  onOpenThread: (threadId: string) => void
  /** another machine is paired or visible: conversations say which one they run on */
  showMachine?: boolean
  /** connector id -> name, so saved permissions read `Railway · get_logs` */
  connectorNames?: Record<string, string>
}

export function Chat(props: Props) {
  const { project, thread, onBack, terminalOpen, onToggleTerminal, onOpenThread } = props
  const term = terminalAccess(project)
  const canTerminal = term === 'local'
  const [dropping, setDropping] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const messages = thread ? thread.messages : project.messages

  // the thread object changes only when something in it changes (reuse-state)
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [project.id, thread, messages.length, project.busy])

  const panelAt = thread ? panelAnchor(messages, thread.state === 'running') : -1

  const offline = project.machine?.online === false ? `${project.machine.name} está offline` : undefined
  const target = thread ? `a thread “${thread.title}”` : `o coordenador do ${project.name}`

  return (
    <main
      className={`chat${dropping ? ' dropping' : ''}`}
      onDragOver={(e) => {
        if (offline || ![...e.dataTransfer.types].includes('Files')) return
        e.preventDefault()
        setDropping(true)
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDropping(false)}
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
            <ThreadMetaChips thread={thread} project={project} connectorNames={props.connectorNames} />
          </>
        ) : (
          <>
            <h1>{project.name}<MachineChip machine={props.showMachine ? project.machine : undefined} /></h1>
            <p>Terminal do coordenador{project.path ? ` · ${project.path}` : ''}</p>
          </>
        )}
      </header>

      <div className="chat-scroll">
        {messages.length === 0 && (
          <p className="empty">Nenhum pedido ainda. Descreva o que o coordenador deve fazer em {project.name}.</p>
        )}
        {messages.map((m, i) => (
          <div key={m.id} className="row">
            <MessageView m={m} agent={thread?.agent} thread={thread} project={project} onOpenThread={onOpenThread} />
            {thread && i === panelAt && <RunPanel t={thread} />}
          </div>
        ))}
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
        <div ref={endRef} />
      </div>

      <QueuedMessages projectId={project.id} threadId={thread?.id} items={thread ? thread.queued : project.queued} />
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
        onSend={props.onSend}
        offline={offline}
      />
      {canTerminal && terminalOpen && <TerminalPanel projectId={project.id} path={project.path} onClose={onToggleTerminal} />}
    </main>
  )
}
