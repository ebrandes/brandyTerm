// The progress of an install or update as the paired machines see it, inside the pushed state:
// the last lines only, and at most twice a second while the command prints.
import type { ActionStatus, AgentActionReport } from '../shared/agent-actions.ts'

const LINES = 12
const CHARS = 200
const EVERY_MS = 500

const reduce = (s: ActionStatus): ActionStatus => ({ ...s, lines: s.lines.slice(-LINES).map((l) => l.slice(0, CHARS)) })

export function createActionReport(publish: (report: AgentActionReport) => void, everyMs = EVERY_MS) {
  let latest: ActionStatus | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let sentAt = 0
  let run = 0
  const send = () => {
    if (timer) clearTimeout(timer)
    timer = null
    sentAt = Date.now()
    publish({ status: latest })
  }
  return {
    update(status: ActionStatus): void {
      const started = latest?.state !== 'running' || latest.agent !== status.agent || latest.kind !== status.kind
      if (started) run = Math.max(Date.now(), run + 1)
      latest = { ...reduce(status), run }
      // a start and an end go out at once; output in between waits its turn
      if (started || status.state !== 'running') return send()
      if (timer) return
      const wait = sentAt + everyMs - Date.now()
      if (wait <= 0) return send()
      timer = setTimeout(send, wait)
      timer.unref?.()
    },
    dispose(): void {
      if (timer) clearTimeout(timer)
      timer = null
    }
  }
}
