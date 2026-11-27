// A tool call waiting for permission. The phone allows or denies this one call; it never lifts the approvals.
import type { ToolApproval } from '../../../shared/types.ts'
import { TOOL_NAMES } from './thread-view.ts'
import { useAction } from './ui.tsx'

export function Approval({ approval, decide }: {
  approval: ToolApproval; decide: (decision: 'allow' | 'deny') => Promise<unknown>
}) {
  const { busy, error, run } = useAction()
  const what = approval.connector
    ? `usar o conector ${approval.connector.name} (${approval.connector.tool})`
    : TOOL_NAMES[approval.tool] ?? `usar ${approval.tool}`
  return (
    <section className="m-ask approval">
      <div className="m-author"><span className="pstatus pstatus-waiting" aria-hidden="true" />A thread quer {what}</div>
      <p className="m-question">{approval.summary}</p>
      {/* shown whole and wrapped (chat.css): nothing of what is being allowed may sit off screen */}
      {approval.detail && <pre className="m-detail">{approval.detail}</pre>}
      {error && <p className="m-error">{error}</p>}
      <div className="m-actions">
        <button className="m-btn" disabled={busy} onClick={() => void run(() => decide('deny'))}>Negar</button>
        <button className="m-btn primary" disabled={busy} onClick={() => void run(() => decide('allow'))}>Permitir</button>
      </div>
    </section>
  )
}
