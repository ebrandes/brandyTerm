// Removes what the old built-in browser left in userData: its session partition (cookies, cache),
// the saved-passwords file and the screenshot folders. Dependencies are injected so it runs in plain Node.
import { join } from 'node:path'

export const OLD_PARTITION = 'persist:brandy-browser'
const PARTITION_DIR = 'brandy-browser'
const PASSWORDS_FILE = 'browser-passwords.json'
const SHOTS = /^browser-shots-\d+$/

export interface CleanupDeps {
  list(dir: string): string[]
  remove(path: string): void
  /** loads the old session to empty it; only when its folder could not be removed */
  clearPartition(): Promise<void>
  log(msg: string): void
}

export function leftovers(userData: string, names: string[]): string[] {
  const out: string[] = []
  if (names.includes(PASSWORDS_FILE)) out.push(join(userData, PASSWORDS_FILE))
  if (names.includes('Partitions')) out.push(join(userData, 'Partitions', PARTITION_DIR))
  for (const n of names) if (SHOTS.test(n)) out.push(join(userData, n))
  return out
}

const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e))

/** Removes the folders and files directly. Loading the old session (clearPartition) is the fallback for a
 * partition folder that will not go: loading it makes Chromium write the folder back, so the cleanup
 * would rerun on every launch. */
export async function cleanBrowserData(userData: string, deps: CleanupDeps): Promise<void> {
  const partition = join(userData, 'Partitions', PARTITION_DIR)
  const hasPartition = deps.list(join(userData, 'Partitions')).includes(PARTITION_DIR)
  const targets = leftovers(userData, deps.list(userData)).filter(p => p !== partition || hasPartition)
  for (const p of targets) {
    try {
      deps.remove(p)
    } catch (e) {
      deps.log(`browser cleanup: ${p}: ${reason(e)}`)
      if (p !== partition) continue
      try { await deps.clearPartition() } catch (e2) { deps.log(`browser cleanup: partition: ${reason(e2)}`) }
    }
  }
}
