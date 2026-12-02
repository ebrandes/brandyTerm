import { TriangleAlert } from 'lucide-react'
import { isAlert } from '../../../shared/thread-watch'
import type { Thread } from '../types'
import { runProgress } from '../run-progress'
import { formatElapsed, runHealth, silenceText, useNow } from '../health'
import './run-activity.css'

/** What is running now, for how long, and when the run last did something. Ticks on its own. */
export function RunActivity({ t }: { t: Thread }) {
  const clock = useNow(1000)
  const { now, tool, activityAt, steps } = runProgress(t)
  const health = runHealth(t, clock)
  // with no call open, the latest step has already ended: don't show it as still running
  const past = !tool && !!activityAt && !!steps.length
  const times = [
    health?.toolSecs !== undefined && `em curso há ${formatElapsed(health.toolSecs)}`,
    health?.state === 'ativo-quieto' && 'processo ativo',
    activityAt && `última atividade há ${formatElapsed(Math.max(0, Math.floor((clock - Date.parse(activityAt)) / 1000)))}`
  ].filter(Boolean)
  // the title already says it is planning
  const shown = now === 'Planejando…' ? undefined : now
  return (
    <>
      {(shown || times.length > 0) && (
        <div className="run-line">
          {shown && (
            <div className="run-now" title={shown}>
              {past ? `Última ação: ${shown}` : shown}
            </div>
          )}
          {times.length > 0 && (
            <div className="run-clock">
              {times.map((x, i) => (
                // each time stays whole: a narrow chat breaks between them
                <span key={i}>{i < times.length - 1 ? `${x} ·` : x}</span>
              ))}
            </div>
          )}
        </div>
      )}
      {/* the watcher's banner says it with actions; this covers the time until its next check */}
      {!(t.watch && isAlert(t.watch.kind)) && health?.state === 'sem-sinal' && (
        <div className="run-silent" role="status">
          <TriangleAlert size={13} />
          {silenceText(health)}
        </div>
      )}
    </>
  )
}
