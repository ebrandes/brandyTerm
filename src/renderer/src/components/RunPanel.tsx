import { Fragment } from 'react'
import { ChevronRight, Circle, CircleCheck, ListChecks, Loader2, Square, Undo2 } from 'lucide-react'
import type { Thread } from '../types'
import { loopNote, runProgress } from '../run-progress'
import { stepsView } from '../steps-view'
import { RunActivity } from './RunActivity'
import { WatchBanner } from './WatchBanner'
import { UsageChips } from './UsageChips'
import { MediaStrip } from './MediaStrip'
import { groupMedia, threadMedia } from '../media-items'
import { usageSummary } from '../../../shared/usage'

interface Props {
  t: Thread
  projectId: string
  /** kept by the chat: the panel moves to another row when a message arrives, and would close by itself */
  stepsOpen: boolean
  onToggleSteps: () => void
  /** the overview card's cancel; absent in a demo project */
  onCancel?: (threadId: string) => void
}

/** Live state, plan and collapsed actions of the current run, Claude Code style. */
export function RunPanel({ t, projectId, stepsOpen, onToggleSteps, onCancel }: Props) {
  const { running, spinning, planning, done, total, todos, steps } = runProgress(t)
  // the same threads the card offers to cancel
  const cancel = onCancel && (running || t.state === 'queued' || t.state === 'waiting') ? () => onCancel(t.id) : undefined
  // counted over the whole thread, not only this run
  const used = usageSummary(t.used)
  if (!total && !steps.length && !running && !cancel && !used) return null
  const actions = stepsView(steps, t.stepCount)
  // without a plan the chat's own strip, at the end, already shows them
  const media = total > 0 ? groupMedia(threadMedia(projectId, t), todos) : undefined
  const cancelButton = cancel && (
    <button className="run-cancel" onClick={cancel} title={running ? 'Cancelar a thread (Esc duas vezes na caixa de mensagem)' : 'Cancelar a thread'}>
      <Square size={9} /> Cancelar
    </button>
  )
  return (
    <div className="run">
      {(spinning || total > 0) && (
        // one card: the live status is the top strip of the plan
        <div className="run-card">
          {spinning && (
            <div className="run-status">
              <div className="run-title">
                <div className="working" role="status">
                  <Loader2 size={14} className="spin" /> <span>{planning ? 'Planejando…' : 'Em execução'}</span>
                </div>
                {cancelButton}
              </div>
              <RunActivity t={t} />
              <UsageChips t={t} />
              {onCancel && <WatchBanner t={t} projectId={projectId} onCancel={() => onCancel(t.id)} />}
            </div>
          )}
          {total > 0 && (
            <div className="plan">
              <div className="plan-head">
                <ListChecks size={14} /> Plano
                <span className="plan-count">
                  {done}/{total}
                </span>
                {/* queued or waiting for you: no status strip, so cancel sits here */}
                {!spinning && cancelButton}
              </div>
              {todos.map((x, i) => {
                const back = loopNote(x)
                return (
                  <Fragment key={i}>
                    <div className={`todo ${x.status}`}>
                      {x.status === 'completed' ? (
                        <CircleCheck size={14} />
                      ) : x.status === 'in_progress' && spinning ? (
                        // a run that stopped leaves its step open: nothing spins any more
                        <Loader2 size={14} className="spin" />
                      ) : (
                        <Circle size={14} />
                      )}
                      <div className="todo-body">
                        <span>{x.text}</span>
                        {back && (
                          <small className="todo-loop">
                            <Undo2 size={11} /> {back}
                          </small>
                        )}
                      </div>
                    </div>
                    <MediaStrip projectId={projectId} threadId={t.id} items={media!.steps[i]} />
                  </Fragment>
                )
              })}
              <MediaStrip projectId={projectId} threadId={t.id} items={media!.rest} label="Sem etapa do plano" />
            </div>
          )}
        </div>
      )}
      {!spinning && !total && cancelButton && <div className="run-title">{cancelButton}</div>}
      {!steps.length && !spinning && used && <p className="steps steps-used" title={used}>Na thread: {used}</p>}
      {steps.length > 0 && (
        <details className="steps" open={stepsOpen}>
          <summary
            onClick={(e) => {
              e.preventDefault()
              onToggleSteps()
            }}
          >
            <ChevronRight size={13} className="chev" />
            {actions.label}
            {used && !spinning && <span className="steps-used" title={used}>· na thread: {used}</span>}
          </summary>
          <ul>
            {actions.items.map((s, i) => (
              <li key={i} title={s}>
                {s}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
