import { messageModelLabel } from '../../../shared/model-prefix.ts'
import { Sparkles, User } from 'lucide-react'
import type { ReactNode } from 'react'
import { NO_PROJECT } from '../../../shared/file-links.ts'
import type { GeneralMessage } from '../../../shared/general-chat.ts'
import { AGENT_NAMES } from '../types'
import { AgentBadge } from './AgentBadge'
import { Rich } from './Rich'

const clock = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

/** A message of the general chat: like a project's, without anything that needs a project. */
export function GeneralMessageView({ message: m, children }: { message: GeneralMessage; children?: ReactNode }) {
  if (m.author === 'system') {
    return <div className={`notice${m.isError ? ' notice-error' : ''}`}><Rich text={m.text} filesIn={NO_PROJECT} /></div>
  }
  const mine = m.author === 'user'
  return (
    <div className={`msg${mine ? ' mine' : ''}`}>
      {mine ? (
        <div className="avatar"><User size={15} /></div>
      ) : m.agent ? (
        <div className="avatar"><AgentBadge agent={m.agent} size="sm" /></div>
      ) : (
        <div className="avatar accent"><Sparkles size={15} /></div>
      )}
      <div className="msg-body">
        <div className="msg-head">
          <span className="msg-author">{mine ? 'Você' : m.agent ? AGENT_NAMES[m.agent] : 'Chat geral'}</span>
          <span className="msg-time">{clock(m.time)}</span>
          {m.model && <span className="msg-model">{messageModelLabel(m.model)}</span>}
        </div>
        <div className={`bubble${m.isError ? ' msg-error' : ''}`}><Rich text={m.text} filesIn={NO_PROJECT} /></div>
        {children}
      </div>
    </div>
  )
}
