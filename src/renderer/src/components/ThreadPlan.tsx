import { useState } from 'react'
import { ChevronRight, Circle, CircleCheck, Loader2, Undo2 } from 'lucide-react'
import type { Thread } from '../types'
import { chipPlan, planOpen, togglePlan } from '../chip-plan'
import './thread-plan.css'

/** The thread's plan, indented under its chip in the coordinator chat. */
export function ThreadPlan({ t }: { t: Thread }) {
  const [, redraw] = useState(0)
  const plan = chipPlan(t)
  if (!plan) return null
  const open = planOpen(t.id, plan.live)
  return (
    <div className={`chip-plan ${plan.phase}`}>
      <button
        type="button"
        className="chip-plan-head"
        aria-expanded={open}
        title={open ? 'Recolher etapas' : 'Mostrar etapas'}
        onClick={() => {
          togglePlan(t.id, plan.live)
          redraw((n) => n + 1)
        }}
      >
        <ChevronRight size={12} className="chip-plan-chev" />
        Plano <span className="chip-plan-count">{plan.done}/{plan.total}</span>
        {!open && plan.live && plan.current && <span className="chip-plan-now" title={plan.current}>{plan.current}</span>}
      </button>
      {open && (
        <ul aria-label={`Etapas da thread ${t.title}`}>
          {plan.steps.map((s, i) => (
            <li key={i} className={`todo ${s.status}`} title={s.text}>
              {s.icon === 'done' ? (
                <CircleCheck size={12} aria-label="concluída" />
              ) : s.icon === 'spin' ? (
                <Loader2 size={12} className="spin" aria-label="em andamento" />
              ) : (
                <Circle size={12} aria-label={s.status === 'in_progress' ? 'em andamento, parada' : 'pendente'} />
              )}
              <span>{s.text}</span>
              {s.again && <Undo2 size={11} className="chip-plan-again" aria-label="retomada" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
