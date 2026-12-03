import { Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { GeneralChatState, GeneralMessage } from '../../../shared/general-chat.ts'
import { generalPrefix } from '../../../shared/model-prefix.ts'
import { AGENT_NAMES, type AgentInfo, type Project } from '../types'
import { api } from '../api'
import { report } from '../notice'
import { AgentBadge } from './AgentBadge'
import { GeneralCards } from './GeneralCards'
import { GeneralComposer } from './GeneralComposer'
import { GeneralMessageView } from './GeneralMessageView'
import { useFollowScroll } from '../useFollowScroll'
import { conversationNews } from '../conversation-news'
import { ChatScroll } from './ChatScroll'
import './general-chat.css'

interface Props {
  chat?: GeneralChatState
  agents: AgentInfo[]
  projects: Project[]
  draft: string
  onDraft: (text: string) => void
  onOpenProject: (projectId: string) => void
}

export function GeneralChat({ chat, agents, projects, draft, onDraft, onOpenProject }: Props) {
  const messages = chat?.messages ?? []
  const archivedCount = chat?.archived ?? 0
  const [showOld, setShowOld] = useState(false)
  const [sendError, setSendError] = useState<string>()
  const [old, setOld] = useState<GeneralMessage[]>([])

  // read again when more messages move to the archive while the old ones are open
  useEffect(() => {
    if (!showOld) return
    let alive = true
    api.general.archived().then((list) => alive && setOld(list)).catch(report)
    return () => { alive = false }
  }, [showOld, archivedCount])

  // a project created, cloned or opened here opens by itself, once; reading the history again never moves the user
  const confirmed = useRef(new Set<string>())
  useEffect(() => {
    for (const m of messages) {
      const id = m.proposal?.id
      if (!id || !confirmed.current.has(id) || !(m.route?.created || m.route?.action) || m.proposal?.state !== 'done') continue
      const projectId = m.route.projectId
      if (!projects.some((p) => p.id === projectId)) continue
      confirmed.current.delete(id)
      onOpenProject(projectId)
    }
  }, [messages, projects, onOpenProject])

  const last = messages.at(-1)
  const follow = useFollowScroll('general', `${conversationNews(messages)}|${last?.proposal?.state}`)

  const installed = agents.filter((a) => a.installed)
  const ready = installed.some((a) => a.id === chat?.agent)
  const running = !!chat?.busy || messages.some((m) => m.proposal?.state === 'running')

  const view = (m: GeneralMessage, readOnly?: boolean) => (
    <GeneralMessageView key={m.id} message={m}>
      {(m.proposal || m.route) && (
        <GeneralCards
          message={m}
          readOnly={readOnly}
          canOpen={projects.some((p) => p.id === m.route?.projectId)}
          onConfirm={(id, option) => {
            confirmed.current.add(id)
            void api.general.confirm(id, option).catch(report)
          }}
          onCancel={(id) => void api.general.cancel(id).catch(report)}
          onOpenProject={onOpenProject}
        />
      )}
    </GeneralMessageView>
  )

  return (
    <main className="chat general-chat">
      <header className="chat-header">
        <h1>Chat geral</h1>
        <p>Pergunte sobre qualquer assunto, ou peça para abrir, clonar ou criar um projeto.</p>
        <div className="gen-agents" role="radiogroup" aria-label="Agente do chat geral">
          {installed.map((a) => (
            <button
              key={a.id}
              role="radio"
              aria-checked={chat?.agent === a.id}
              className={`gen-agent${chat?.agent === a.id ? ' active' : ''}`}
              onClick={() => { setSendError(undefined); void api.general.setAgent(a.id).catch(report) }}
            >
              <AgentBadge agent={a.id} size="sm" /> {AGENT_NAMES[a.id]}
            </button>
          ))}
        </div>
      </header>

      <ChatScroll follow={follow}>
        {archivedCount > 0 && (
          <button className="gen-secondary gen-older" onClick={() => setShowOld((v) => !v)}>
            {showOld ? 'Ocultar antigas' : `Mostrar antigas (${archivedCount})`}
          </button>
        )}
        {showOld && old.length > 0 && <div className="gen-archive">{old.map((m) => view(m, true))}</div>}
        {!messages.length && !archivedCount && (
          <p className="empty">Pergunte qualquer coisa, ou algo como “cria um projeto teste em ~/Projects/teste”.</p>
        )}
        {messages.map((m) => view(m))}
        {chat?.busy && (
          <div className="working pad"><Loader2 size={14} className="spin" /> Pensando…</div>
        )}
      </ChatScroll>

      {!installed.length && <p className="gen-status">Nenhum agente instalado nesta máquina.</p>}
      <GeneralComposer
        draft={draft}
        onDraft={(text) => { setSendError(undefined); onDraft(text) }}
        error={sendError}
        disabled={!ready}
        onStop={running ? () => void api.general.stop().catch(report) : undefined}
        onSend={(text) => {
          // a bad `!model-effort` prefix is refused here, with the draft kept
          const prefix = chat && generalPrefix(text, chat.agent)
          if (prefix?.kind === 'error') return setSendError(prefix.message)
          setSendError(undefined)
          follow.toEnd()
          onDraft('')
          // a failed send gives the text back
          void api.general.send(text).catch((e) => { onDraft(text); report(e) })
        }}
      />
    </main>
  )
}
