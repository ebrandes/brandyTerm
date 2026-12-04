import { useState } from 'react'
import { Archive, CircleCheck, CircleDot, RotateCw, ShieldCheck, ShieldQuestion, X } from 'lucide-react'
import type { ApprovalDecision, Thread } from '../types'
import { contextLabel, contextShare } from '../health'
import { api } from '../api'
import { report } from '../notice'
import { ruleLabel } from '../rule-label'
import { LoginCard } from '../connectors/LoginCard'
import { canRetire } from '../../../shared/thread-retire.ts'
import { threadContextUse } from '../../../shared/context-limit.ts'
import type { Project } from '../types'
import './attention.css'

const TOOL_NAMES: Record<string, string> = {
  Bash: 'rodar um comando',
  Edit: 'editar um arquivo',
  Write: 'criar ou sobrescrever um arquivo',
  NotebookEdit: 'editar um notebook',
  WebFetch: 'abrir uma página da web',
  WebSearch: 'pesquisar na web'
}

interface AttentionProps {
  t: Thread
  projectId: string
  /** opens another thread (the one that replaced this) */
  onOpenThread?: (id: string) => void
}

/** What a thread needs from the user right now: a connector login, a tool to approve, or a pending item to close. */
export function ThreadAttention({ machine, ...props }: AttentionProps & { machine?: Project['machine'] }) {
  return (
    <>
      {(props.t.logins ?? []).map((l) => <LoginCard key={l.connectorId} login={l} remote={machine?.remote === true} place="thread" machineName={machine?.name} />)}
      <Attention {...props} />
    </>
  )
}

/** An interrupted or failed thread can be discarded; a set-aside one points to what replaced it. */
function SetAside({ t, projectId, onOpenThread }: AttentionProps) {
  // one click, one turn: a second one before the thread shows as running would queue a copy
  const [sending, setSending] = useState(false)
  const r = t.retired
  if (r) {
    const by = r.by
    return (
      <div className="attn pending">
        <div className="attn-head">
          <Archive size={14} /> {r.reason === 'superseded' ? 'Substituída' : 'Descartada'}
          {r.byTitle && ` por “${r.byTitle}”`}
        </div>
        <p className="attn-hint">Não conta mais como pendente. Escreva aqui se quiser retomá-la mesmo assim.</p>
        {by && onOpenThread && (
          <div className="attn-actions">
            <button onClick={() => onOpenThread(by)}>Abrir a thread nova</button>
          </div>
        )}
      </div>
    )
  }
  if (!canRetire(t)) return null
  const full = t.state === 'failed' && !!t.handoff
  const stopped = t.state === 'interrupted' && !!t.sessionId
  const resume = () => {
    setSending(true)
    api
      .send({ projectId, threadId: t.id, text: 'Continue de onde parou.' })
      .catch(report)
      .finally(() => setSending(false))
  }
  return (
    <div className="attn pending">
      <p className="attn-hint">
        {full
          ? 'A conversa desta thread ficou sem espaço. O que foi feito continua salvo; continue numa sessão nova.'
          : stopped
            ? `${t.note?.replace(/\.$/, '') ?? 'Interrompida'}. Retome, escreva aqui ou descarte se não precisa mais.`
            : 'Escreva aqui para retomar de onde parou, ou descarte se não precisa mais.'}
      </p>
      <div className="attn-actions">
        {full && (
          <button className="primary" disabled={sending} onClick={resume}>
            <RotateCw size={13} /> Continuar em sessão nova
          </button>
        )}
        {stopped && (
          <button className="primary" disabled={sending} onClick={resume}>
            <RotateCw size={13} /> Retomar
          </button>
        )}
        <button onClick={() => void api.retireThread({ projectId, threadId: t.id })} title="Tira esta thread das pendências, sem apagar">
          <Archive size={13} /> Descartar
        </button>
      </div>
    </div>
  )
}

/** takes the focus when the request shows up, without pulling the conversation to it */
const focusInPlace = (button: HTMLButtonElement | null) => button?.focus({ preventScroll: true })

function Attention({ t, projectId, onOpenThread }: AttentionProps) {
  const a = t.approval
  if (a) {
    const answer = (decision: ApprovalDecision) => void api.approveTool({ projectId, threadId: t.id, id: a.id, decision })
    const head = a.always ?? (a.tool === 'Bash' ? 'Sempre este comando nesta thread' : 'Sempre nesta thread')
    const conn = a.connector
    return (
      <div className="attn approval" role="alert">
        <div className="attn-head">
          <ShieldQuestion size={15} /> {conn ? <>A thread quer usar o {conn.name}: {conn.tool}</> : <>A thread quer {TOOL_NAMES[a.tool] ?? `usar ${a.tool}`}</>}
        </div>
        {a.detail && <pre className="attn-detail">{a.detail}</pre>}
        <div className="attn-actions">
          <button className="primary" onClick={() => answer('allow')} ref={focusInPlace}>
            Permitir
          </button>
          <button onClick={() => answer('always')}>{head}</button>
          {conn ? (
            <button onClick={() => answer('forever')} title="Libera esta ferramenta do conector em todas as threads">
              Sempre
            </button>
          ) : (
            <button onClick={() => answer('all')} title="Libera todos os comandos e edições desta thread, até você desligar no topo">
              Permitir tudo nesta thread
            </button>
          )}
          <button className="danger" onClick={() => answer('deny')}>
            Negar
          </button>
        </div>
      </div>
    )
  }
  if (t.state === 'done' && t.pending) {
    return (
      <div className="attn pending">
        <div className="attn-head">
          <CircleDot size={14} /> Precisa de você: {t.pending}
        </div>
        {t.kept && <p className="attn-hint">Coordenador manteve aberta: {t.kept}</p>}
        <p className="attn-hint">Responda aqui para a thread continuar, ou feche se já resolveu.</p>
        <div className="attn-actions">
          <button onClick={() => void api.resolveThread({ projectId, threadId: t.id })}>
            <CircleCheck size={13} /> Marcar como resolvida
          </button>
        </div>
      </div>
    )
  }
  return <SetAside t={t} projectId={projectId} onOpenThread={onOpenThread} />
}

/** true when the thread is blocked on the user (question or tool approval) */
export const needsUser = (t: Thread) => t.state === 'waiting' || !!t.approval

/** "Permitindo tudo" badge, with a button to go back to asking. Security alert: keep it visible. */
export function AllowAllChip({ t, projectId }: { t: Thread; projectId: string }) {
  return (
    <span className="chip warn" title="Comandos e edições desta thread rodam sem perguntar">
      <ShieldCheck size={12} /> Permitindo tudo
      <button
        className="chip-x"
        onClick={() => void api.setAllowAll({ projectId, threadId: t.id, on: false })}
        aria-label="Voltar a pedir aprovação nesta thread"
        title="Voltar a pedir aprovação"
      >
        <X size={11} />
      </button>
    </span>
  )
}

/** The project's "permitir tudo", a state apart from the thread's: its X turns off only the project's. Keep it visible. */
export function ProjectAllowAllChip({ project }: { project: Project }) {
  return (
    <span className="chip warn" title="As threads deste projeto não pedem aprovação de comandos, edições e conectores; o Codex tem acesso à internet">
      <ShieldCheck size={12} /> Projeto: permitindo tudo
      {!project.machine?.remote && (
        <button
          className="chip-x"
          onClick={() => void api.setProjectAllowAll({ projectId: project.id, on: false }).catch(report)}
          aria-label="Voltar a pedir aprovação neste projeto"
          title="Voltar a pedir aprovação no projeto"
        >
          <X size={11} />
        </button>
      )}
    </span>
  )
}

/** Header chips of a thread: "permitindo tudo" (with a way to turn it off) and context in use. */
export function ThreadChips({ t, projectId, connectorNames }: { t: Thread; projectId: string; connectorNames?: Record<string, string> }) {
  const ctx = t.context && t.context.used > 0 ? threadContextUse(t.context) : undefined
  const rules = t.allow?.length ?? 0
  return (
    <>
      {t.allowAll ? (
        <AllowAllChip t={t} projectId={projectId} />
      ) : (
        rules > 0 && (
          <span className="chip" title={(t.allow ?? []).map((r) => ruleLabel(r, connectorNames)).join(', ')}>
            <ShieldCheck size={12} /> {rules} {rules === 1 ? 'permissão' : 'permissões'} salvas
          </span>
        )
      )}
      {ctx && (
        <span className={`chip${contextShare(ctx) >= 0.7 ? ' warn' : ''}`} title="Contexto em uso na sessão desta thread; ao chegar perto do limite, o agente resume a conversa sozinho">
          contexto {contextLabel(ctx)}
        </span>
      )}
    </>
  )
}
