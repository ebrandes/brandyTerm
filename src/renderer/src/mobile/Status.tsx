// The desktop's status marks: a spinner means running, amber means it is waiting for you.
import '../components/project-status.css'
import type { Thread } from '../../../shared/types.ts'
import { threadMark } from './thread-view.ts'

export function Spinner() {
  return (
    <span className="pstatus-spinner" role="img" aria-label="executando">
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle className="pstatus-track" cx="8" cy="8" r="6" />
        <path className="pstatus-arc" d="M8 2a6 6 0 0 1 6 6" />
        <g className="pstatus-static"><path d="M8 4.5V8l2.4 1.6" /></g>
      </svg>
    </span>
  )
}

export function ThreadMark({ thread }: { thread: Thread }) {
  const mark = threadMark(thread)
  if (mark === 'running') return <Spinner />
  if (mark === 'waiting') return <span className="pstatus pstatus-waiting" role="img" aria-label="aguardando você" />
  return <span className={`m-dot ${thread.state}`} aria-hidden="true" />
}
