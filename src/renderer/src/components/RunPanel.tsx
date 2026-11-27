import { ChevronRight, Circle, CircleCheck, ListChecks, Loader2 } from 'lucide-react'
import type { Thread } from '../types'
import { runProgress } from '../run-progress'
import { RunActivity } from './RunActivity'

/** Live state, plan and collapsed actions of the current run, Claude Code style. */
export function RunPanel({ t }: { t: Thread }) {
  const { running, spinning, planning, done, total, todos, steps } = runProgress(t)
  if (!total && !steps.length && !running) return null
  return (
    <div className="run">
      {spinning && (
        <div className="run-head">
          <div className="working" role="status">
            <Loader2 size={14} className="spin" /> {planning ? 'Planejando…' : 'Em execução'}
            {total > 0 && (
              <span className="plan-count">
                {done}/{total}
              </span>
            )}
          </div>
          <RunActivity t={t} />
        </div>
      )}
      {total > 0 && (
        <div className="plan">
          <div className="plan-head">
            <ListChecks size={14} /> Plano
            <span className="plan-count">
              {done}/{total}
            </span>
          </div>
          {todos.map((x, i) => (
            <div key={i} className={`todo ${x.status}`}>
              {x.status === 'completed' ? (
                <CircleCheck size={14} />
              ) : x.status === 'in_progress' && spinning ? (
                // a run that stopped leaves its step open: nothing spins any more
                <Loader2 size={14} className="spin" />
              ) : (
                <Circle size={14} />
              )}
              <span>{x.text}</span>
            </div>
          ))}
        </div>
      )}
      {steps.length > 0 && (
        <details className="steps">
          <summary>
            <ChevronRight size={13} className="chev" />
            {steps.length} {steps.length === 1 ? 'ação' : 'ações'}
          </summary>
          <ul>
            {steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
