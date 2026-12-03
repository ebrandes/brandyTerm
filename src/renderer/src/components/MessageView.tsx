import { messageModelLabel } from '../../../shared/model-prefix.ts'
import { ListChecks, Sparkles, User } from 'lucide-react'
import { Fragment, memo } from 'react'
import { AGENT_NAMES, type AgentId, type Message, type Thread } from '../types'
import { AgentBadge } from './AgentBadge'
import { Rich } from './Rich'
import { PathText } from './PathText'
import { linkRoot } from '../file-link-actions'
import { ThreadChip } from './ThreadChip'
import { ThreadPlan } from './ThreadPlan'
import { latestLinks } from '../chip-plan'
import { MessageFiles } from './MessageFiles'
import { ArtifactCards } from './ArtifactCards'
import { filesForSummary } from '../artifacts'
import { AskCard } from './AskCard'
import { ThreadAsk } from './ThreadAsk'
import { stripQuestion } from '../../../shared/ask-question.ts'
import { sameMessage, type MessageProps } from '../message-deps'
import { countRender } from '../perf'
import { summaryLines } from '../summary-view'
import { peerSender } from '../../../shared/thread-peer.ts'

const time = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

function Avatar({ m, agent }: { m: Message; agent?: AgentId }) {
  if (m.author === 'user') return <div className="avatar"><User size={15} /></div>
  if (m.author === 'agent' && agent) return <div className="avatar"><AgentBadge agent={agent} size="sm" /></div>
  return <div className="avatar accent"><Sparkles size={15} /></div>
}

function View({ m, agent, thread, project, onOpenThread }: MessageProps) {
  countRender('MessageView')
  const inThread = !!thread
  // in its own thread, the question lines of a reply become the card below the text
  const asking = m.author === 'agent' && !m.plan ? thread : undefined
  const text = asking ? stripQuestion(m.text) : m.text
  // artifact cards need a real project folder
  const artifacts = !project.demo && !!project.path
  // each summary shows only the files of the run it reports
  const runFiles = (threadId: string) =>
    filesForSummary(project.threads.find((t) => t.id === threadId)?.files ?? [], project.messages, project.messages.indexOf(m), threadId)
  const linked = (m.threads ?? []).map((id) => project.threads.find((t) => t.id === id)).filter((t): t is Thread => !!t)
  if (m.author === 'system')
    return (
      <div className={`notice${m.isError ? ' notice-error' : ''}`}>
        <Rich text={m.text} filesIn={linkRoot(project)} />
      </div>
    )
  const label =
    m.author === 'user'
      ? peerSender(m.text)
        ? `Thread “${peerSender(m.text)}”`
        : 'Você'
      : m.author === 'coordinator'
        ? inThread
          ? 'Delegado pelo coordenador'
          : 'Coordenador'
        : agent
          ? AGENT_NAMES[agent]
          : 'Thread'
  return (
    <div className={`msg${m.author === 'user' ? ' mine' : ''}`}>
      <Avatar m={m} agent={agent} />
      <div className="msg-body">
        <div className="msg-head">
          <span className="msg-author">{label}</span>
          <span className="msg-time">{time(m.time)}</span>
          {m.model && <span className="msg-model">{messageModelLabel(m.model)}</span>}
        </div>
        {m.attachments?.length ? <MessageFiles items={m.attachments} projectId={project.id} /> : null}
        {text && (
          <div className={`bubble${m.isError ? ' msg-error' : ''}`}>
            <Rich text={text} projectId={artifacts ? project.id : undefined} filesIn={linkRoot(project)} />
          </div>
        )}
        {linked.length > 0 && (
          <div className="thread-chips">
            {linked.map((t) => (
              <Fragment key={t.id}>
                <ThreadChip t={t} onOpen={onOpenThread} />
                {!thread && latestLinks(project.messages).get(t.id) === m.id && <ThreadPlan t={t} projectId={project.id} />}
              </Fragment>
            ))}
          </div>
        )}
        {m.ask && <AskCard project={project} ask={m.ask} onOpenThread={thread ? undefined : onOpenThread} />}
        {asking && <ThreadAsk project={project} thread={asking} message={m} />}
        {m.summaries && (
          <div className="summaries">
            <div className="summaries-head">
              <ListChecks size={14} /> Resumos recebidos
            </div>
            {m.summaries.map((s) => (
              <div
                className={`summary${s.threadId ? ' clickable' : ''}`}
                key={s.title}
                role={s.threadId ? 'button' : undefined}
                tabIndex={s.threadId ? 0 : undefined}
                onClick={() => s.threadId && onOpenThread(s.threadId)}
                onKeyDown={(e) => s.threadId && (e.key === 'Enter' || e.key === ' ') && onOpenThread(s.threadId)}
                title={s.threadId ? 'Abrir a thread' : undefined}
              >
                <AgentBadge agent={s.agent} />
                <div>
                  <div className="summary-title">
                    {AGENT_NAMES[s.agent]} <span className="sep">·</span> {s.title}
                  </div>
                  <div className="summary-text"><PathText text={s.text} projectId={linkRoot(project)} /></div>
                  {summaryLines(s).map((l) => (
                    <div className={`summary-line ${l.kind}`} key={l.kind}>
                      <strong>{l.label}:</strong> <PathText text={l.text} projectId={linkRoot(project)} />
                    </div>
                  ))}
                  {artifacts && s.threadId && <ArtifactCards projectId={project.id} files={runFiles(s.threadId)} />}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/** One message of the chat, drawn again only when something it shows changes (see message-deps). */
export const MessageView = memo(View, sameMessage)
