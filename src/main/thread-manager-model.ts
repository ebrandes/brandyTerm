// The thread manager's cheap model: one haiku call, no tools, with a timeout.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Project } from '../shared/types.ts'
import { claudeAdapter } from './adapters/claude.ts'
import { runOnce } from './run.ts'
import { MANAGER_RULES } from './thread-manager-prompt.ts'

const TIMEOUT_MS = 120_000

/** a folder without project settings: the manager reads no code, so the project's hooks stay out */
function quietDir(): string {
  const dir = join(tmpdir(), 'brandyterm-manager')
  mkdirSync(dir, { recursive: true })
  return dir
}

export async function askManager(_p: Project, prompt: string): Promise<string | null> {
  const { handle, result } = runOnce(claudeAdapter, {
    cwd: quietDir(),
    prompt: `${MANAGER_RULES}\n\n${prompt}`,
    model: 'haiku',
    effort: 'low',
    tools: 'none',
    tag: { kind: 'other' }
  })
  const timer = setTimeout(() => handle.cancel(), TIMEOUT_MS)
  try {
    const r = await result
    return r.done?.ok ? r.done.text : null
  } finally {
    clearTimeout(timer)
  }
}
