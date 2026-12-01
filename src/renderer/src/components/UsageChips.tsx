import type { Thread } from '../../../shared/types.ts'
import { usageChips } from '../../../shared/usage.ts'
import './usage-chips.css'

const COMPACT = 3

/** What the thread is using now and what it has used, with counts. Nothing used, nothing shown. */
export function UsageChips({ t, compact }: { t: Pick<Thread, 'used' | 'using' | 'state'>; compact?: boolean }) {
  const alive = t.state === 'running' || t.state === 'waiting'
  const { chips, rest } = usageChips(t.used, alive ? t.using : undefined, compact ? COMPACT : undefined)
  if (!chips.length) return null
  return (
    <span className="usage-chips" aria-label="Uso de MCP, skills e plugins nesta thread">
      {chips.map((c) => (
        <span key={c.key} className={c.live ? 'usage-chip live' : 'usage-chip'} title={c.text}>
          {c.live && <i aria-hidden />}
          <span>{c.text}</span>
        </span>
      ))}
      {rest.length > 0 && (
        <span className="usage-chip" title={rest.join('\n')}>
          +{rest.length}
        </span>
      )}
    </span>
  )
}
