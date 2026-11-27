// Asks for the agents' published versions at startup and every 6 hours, never on a redraw. A check
// only reads: installing and updating stay behind the panel's confirmation.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { app, net } from 'electron'
import { createLatestChecker, type LatestVersions } from './agent-latest.ts'
import { diagLog } from './diag-log.ts'

const EVERY_MS = 6 * 60 * 60 * 1000
const TIMEOUT_MS = 15_000

// net.fetch follows the system's proxy settings
async function fetchText(url: string): Promise<string> {
  const res = await net.fetch(url, { headers: { 'user-agent': 'BrandyTerm' }, signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.text()
}

function claudeChannel(): string | undefined {
  try {
    const dir = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude')
    return (JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')) as { autoUpdatesChannel?: string }).autoUpdatesChannel
  } catch {
    return undefined
  }
}

export interface LatestHost {
  refreshAgents(): Promise<void>
  setLatest(latest: LatestVersions): void
}

export function registerAgentLatest(host: LatestHost): void {
  const checker = createLatestChecker({
    fetchText,
    claudeChannel,
    platform: process.platform,
    arch: process.arch,
    onError: (id, error) => diagLog('agents', 'warn', 'latest version check failed', { agent: id, error: error instanceof Error ? error.message : String(error) })
  })
  const check = async () => host.setLatest(await checker.check())
  const report = (error: unknown) => diagLog('agents', 'warn', 'latest version check failed', { error: String(error) })
  void check().catch(report)
  // detect again too: a CLI may have updated itself since the last look
  const timer = setInterval(() => void host.refreshAgents().then(check).catch(report), EVERY_MS)
  app.once('before-quit', () => clearInterval(timer))
}
