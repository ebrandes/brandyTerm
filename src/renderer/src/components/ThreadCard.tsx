import { modelLabel } from '../../../shared/thread-phase'
import { liveLine, liveNote } from '../../../shared/plain-activity.ts'
import { memo, useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react'
import {
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleDot,
  Clock3,
  Gauge,
  ListChecks,
  Loader2,
  MessageCircleQuestion,
  Square,
  TriangleAlert
} from 'lucide-react'
import { AGENT_NAMES, EFFORT_LABEL, type Project, type Thread } from '../types'
import { AgentBadge } from './AgentBadge'
import { UsageChips } from './UsageChips'
import { api } from '../api'
import { contextLabel, contextShare, runHealth, silenceText, useNow, type RunHealth } from '../health'
import { retiredLabel } from '../../../shared/thread-retire.ts'
import './thread-card.css'
import { PathText } from './PathText'
import { linkRoot } from '../file-link-actions'
import { countRender } from '../perf'

type Tone = 'run' | 'wait' | 'done' | 'fail' | 'idle'

const STATE: Record<Thread['state'], { label: string; tone: Tone }> = {
  running: { label: 'Em execução', tone: 'run' },
  waiting: { label: 'Aguardando você', tone: 'wait' },
  done: { label: 'Resolvida', tone: 'done' },
  queued: { label: 'Em fila', tone: 'idle' },
  failed: { label: 'Falhou', tone: 'fail' },
  interrupted: { label: 'Interrompida', tone: 'fail' },
  cancelled: { label: 'Cancelada', tone: 'idle' }
}

function status(t: Thread, health?: RunHealth): { label: string; tone: Tone } {
  if (t.retired) return { label: retiredLabel(t).replace(/^./, (c) => c.toUpperCase()), tone: 'idle' }
  if (t.approval) return { label: 'Aprovar ação', tone: 'wait' }
  if (health?.state === 'sem-sinal') return { label: health.toolSecs === undefined ? 'Parada?' : 'Sem sinal', tone: 'wait' }
  if (health?.state === 'ativo-quieto')
    return { label: `Rodando há ${Math.floor((health.toolSecs ?? health.silentSecs) / 60)} min · processo ativo`, tone: 'run' }
  if (health?.state === 'longo') return { label: `Comando longo · ${Math.floor(health.toolSecs! / 60)} min`, tone: 'run' }
  if (t.state === 'done' && t.pending) return { label: 'Precisa de você', tone: 'wait' }
  if (t.state === 'done' && t.review) return { label: 'Concluída · conferir', tone: 'done' }
  return STATE[t.state]
}

function StateIcon({ t, silent }: { t: Thread; silent: boolean }) {
  const state = t.state
  if (t.retired) return <Clock3 size={13} />
  if (t.approval) return <MessageCircleQuestion size={13} />
  if (silent) return <TriangleAlert size={13} />
  if (state === 'running') return <Loader2 size={13} className="spin" />
  if (state === 'done') return t.pending ? <CircleDot size={13} /> : <CircleCheck size={13} />
  if (state === 'waiting') return <MessageCircleQuestion size={13} />
  if (state === 'failed' || state === 'interrupted') return <CircleAlert size={13} />
  return <Clock3 size={13} />
}

/** Summary clamped to 3 lines; clicking it (or the toggle) expands it in place. */
function Summary({ text, root }: { text: string; root: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [clamped, setClamped] = useState(false)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || expanded) return
    const check = () => setClamped(el.scrollHeight > el.clientHeight + 1)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [text, expanded])

  const canExpand = clamped || expanded
  const toggle = (e: SyntheticEvent) => {
    e.stopPropagation()
    setExpanded((v) => !v)
  }
  return (
    <div className={`tcard-summary-wrap${canExpand ? ' can-expand' : ''}`}>
      <p ref={ref} className={`tcard-summary${expanded ? ' expanded' : ''}`} onClick={canExpand ? toggle : undefined}>
        <PathText text={text} projectId={root} />
      </p>
      {canExpand && (
        <button className="tcard-more" onClick={toggle} aria-expanded={expanded}>
          <ChevronDown size={13} className="chev" />
          {expanded ? 'Mostrar menos' : 'Mostrar mais'}
        </button>
      )}
    </div>
  )
}

interface Props {
  t: Thread
  project: Project
  selected: boolean
  onSelect: (id: string) => void
  onCancel: (id: string) => void
}

function Card({ t, project, selected, onSelect, onCancel }: Props) {
  countRender('ThreadCard')
  const now = useNow()
  const health = runHealth(t, now)
  const silent = health?.state === 'sem-sinal'
  const st = status(t, health)
  const raw = t.tool?.label ?? t.steps?.at(-1)
  const last = raw && liveLine(raw)
  const ctx = t.context && t.context.used > 0 ? t.context : undefined
  const open = t.state === 'running' || t.state === 'queued' || t.state === 'waiting'
  const todos = t.todos ?? []
  const done = todos.filter((x) => x.status === 'completed').length
  const text = open || t.state !== 'done' ? liveNote(t) : t.summary
  const canOpen = !project.demo

  return (
    <article className={`tcard tone-${st.tone}${selected ? ' selected' : ''}`}>
      <div className="tcard-top">
        <span className="tcard-status">
          <StateIcon t={t} silent={silent} />
          {st.label}
        </span>
        {canOpen && (
          <span className="tcard-actions">
            {(t.state === 'waiting' || (t.state === 'done' && t.pending)) && !t.retired && (
              <button
                className="tcard-conclude"
                onClick={() => void api.resolveThread({ projectId: project.id, threadId: t.id })}
                aria-label={`Concluir a thread ${t.title}`}
                title="Dar esta thread por resolvida"
              >
                <Check size={11} /> Concluir
              </button>
            )}
            {open && (
              <button
                className="tcard-cancel"
                onClick={(e) => {
                  e.stopPropagation()
                  onCancel(t.id)
                }}
                aria-label={`Cancelar a thread ${t.title}`}
              >
                <Square size={9} /> Cancelar
              </button>
            )}
          </span>
        )}
      </div>

      <h3 className="tcard-title" title={t.title}>
        {/* the title button stretches over the whole card: one tab stop, one click target */}
        <button
          className="tcard-open"
          onClick={() => canOpen && onSelect(t.id)}
          aria-pressed={selected}
          aria-disabled={!canOpen || undefined}
        >
          <span className="tcard-title-text">{t.title}</span>
        </button>
      </h3>

      <div className="tcard-meta">
        <span className="tcard-agent">
          <AgentBadge agent={t.agent} size="sm" />
          {AGENT_NAMES[t.agent]}
          {modelLabel(t) && <span className="tcard-model">{modelLabel(t)}</span>}
        </span>
        <span>
          <Gauge size={12} />
          {EFFORT_LABEL[t.effort]}
        </span>
        {ctx && (
          <span className={`tcard-ctx${contextShare(ctx) >= 0.7 ? ' high' : ''}`} title={`Contexto em uso: ${contextLabel(ctx)}`}>
            ctx {Math.round(contextShare(ctx) * 100)}%
          </span>
        )}
        {todos.length > 0 && (
          <span className="tcard-progress" title={`${done} de ${todos.length} tarefas concluídas`}>
            <ListChecks size={12} />
            {done}/{todos.length}
          </span>
        )}
      </div>
      <UsageChips t={t} compact />

      {todos.length > 0 && open && (
        <div className="tcard-bar" aria-hidden="true">
          <i style={{ width: `${(done / todos.length) * 100}%` }} />
        </div>
      )}
      {silent && (
        <p className="tcard-alert" role="status">
          {silenceText(health!)}
          {last ? ` Último passo: ${last.replace(/[.…]+$/, '')}.` : ''} Abra para ver ou cancele.
        </p>
      )}
      {t.approval && <p className="tcard-alert">Esperando você permitir: <PathText text={t.approval.summary} projectId={linkRoot(project)} /></p>}
      {t.pending && !open && <p className="tcard-pending">Falta: <PathText text={t.pending} projectId={linkRoot(project)} /></p>}
      {t.kept && t.pending && !open && <p className="tcard-pending">Coordenador manteve aberta: <PathText text={t.kept} projectId={linkRoot(project)} /></p>}
      {t.review && !t.pending && !open && <p className="tcard-pending">Conferir: <PathText text={t.review} projectId={linkRoot(project)} /></p>}
      {text && <Summary text={text} root={linkRoot(project)} />}
    </article>
  )
}

/** of the project a card reads `demo`, its id and folder (fixed for a thread); its clock (useNow) is internal state and keeps ticking */
export const ThreadCard = memo(
  Card,
  (a, b) => a.t === b.t && a.project.demo === b.project.demo && a.selected === b.selected && a.onSelect === b.onSelect && a.onCancel === b.onCancel
)
