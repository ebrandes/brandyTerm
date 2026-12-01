import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { AgentInfo } from '../shared/types.ts'

// What was detected last time. Asking each CLI takes seconds (agy checks its login online), so a
// start shows this right away and detects again behind the window.

export const agentsCacheFile = (stateFile: string): string => join(dirname(stateFile), 'agents-cache.json')

export function loadAgentsCache(file: string): AgentInfo[] | null {
  try {
    const list = JSON.parse(readFileSync(file, 'utf8')) as AgentInfo[]
    const valid = Array.isArray(list) && list.length > 0 && list.every((a) => typeof a?.id === 'string' && typeof a.installed === 'boolean')
    return valid ? list : null
  } catch {
    return null
  }
}

export function saveAgentsCache(file: string, agents: AgentInfo[]): void {
  try {
    writeFileSync(file, JSON.stringify(agents), 'utf8')
  } catch {
    // the next start detects before showing
  }
}

/** Resolves once there is a list to start with: the cached one at once, otherwise the detected one. */
export async function startWithCache(file: string, use: (cached: AgentInfo[]) => void, detect: () => Promise<void>): Promise<void> {
  const cached = loadAgentsCache(file)
  if (!cached) return detect()
  use(cached)
  void detect().catch((e) => console.error('[agents]', e))
}
