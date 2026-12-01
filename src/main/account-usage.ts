import { spawnCli, type ResolvedCli } from './adapters/proc.ts'
import type { LimitWindow } from '../shared/account-types.ts'

/**
 * The plan usage behind the CLI's /usage screen, asked through the `get_usage` control request:
 * no message goes to a model, so it costs nothing and does not start a 5h window.
 */

export interface PlanUsage {
  fiveHour?: LimitWindow
  sevenDay?: LimitWindow
  /** epoch second the last full window resets; undefined while there is room */
  limitedUntil?: number
}

const TIMEOUT_MS = 20_000

/** null from the CLI: nothing used in that window. A window without a number stays unknown. */
function readWindow(raw: any): LimitWindow | undefined {
  if (raw === null) return { utilization: 0 }
  if (typeof raw?.utilization !== 'number') return undefined
  const reset = Date.parse(raw.resets_at)
  return { utilization: raw.utilization / 100, ...(Number.isNaN(reset) ? {} : { resetsAt: Math.round(reset / 1000) }) }
}

/** `reply` is the control response body; null when it carries no plan limits. */
export function parseUsage(reply: any, nowSec: number): PlanUsage | null {
  const limits = reply?.rate_limits_available ? reply.rate_limits : null
  if (!limits) return null
  const fiveHour = readWindow(limits.five_hour)
  const sevenDay = readWindow(limits.seven_day)
  if (!fiveHour && !sevenDay) return null
  const full = [fiveHour, sevenDay].flatMap((w) => (w && w.utilization >= 1 ? [w.resetsAt ?? nowSec + 3600] : []))
  return { fiveHour, sevenDay, limitedUntil: full.length ? Math.max(...full) : undefined }
}

/** null when this account gives no usage this way (token without profile access, old CLI, offline). */
export async function fetchUsage(cli: ResolvedCli, cwd: string, env: NodeJS.ProcessEnv): Promise<PlanUsage | null> {
  let usage = null as PlanUsage | null
  const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--setting-sources', 'project', '--tools', '', '--strict-mcp-config']
  const request = { type: 'control_request', request_id: 'usage', request: { subtype: 'get_usage', skip_behaviors: true } }
  const run = spawnCli(cli, args, {
    cwd,
    env,
    input: JSON.stringify(request) + '\n',
    onLine: (line) => {
      try {
        const ev = JSON.parse(line)
        if (ev.type === 'control_response' && ev.response?.subtype === 'success') usage = parseUsage(ev.response.response, Math.floor(Date.now() / 1000))
      } catch {
        // not JSON
      }
    }
  })
  const timer = setTimeout(run.cancel, TIMEOUT_MS)
  await run.done
  clearTimeout(timer)
  return usage
}
