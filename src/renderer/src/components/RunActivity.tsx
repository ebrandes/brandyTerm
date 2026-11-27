import { TriangleAlert } from 'lucide-react'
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
    activityAt && `última atividade há ${formatElapsed(Math.max(0, Math.floor((clock - Date.parse(activityAt)) / 1000)))}`
  ].filter(Boolean)
  return (
    <>
      {now && now !== 'Planejando…' && (
        <div className="run-now" title={now}>
          {past ? `Última ação: ${now}` : now}
        </div>
      )}
      {times.length > 0 && <div className="run-clock">{times.join(' · ')}</div>}
      {health?.state === 'sem-sinal' && (
        <div className="run-silent" role="status">
          <TriangleAlert size={13} />
          {silenceText(health)}
        </div>
      )}
    </>
  )
}
