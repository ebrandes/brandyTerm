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

export async function cleanBrowserData(userData: string, deps: CleanupDeps): Promise<void> {
  const partition = join(userData, 'Partitions', PARTITION_DIR)
  const hasPartition = deps.list(join(userData, 'Partitions')).includes(PARTITION_DIR)
  const targets = leftovers(userData, deps.list(userData)).filter(p => p !== partition || hasPartition)
  if (targets.length === 0) return
  if (hasPartition) {
    try { await deps.clearPartition() } catch (e) { deps.log(`browser cleanup: partition: ${reason(e)}`) }
  }
  for (const p of targets) {
    try { deps.remove(p) } catch (e) { deps.log(`browser cleanup: ${p}: ${reason(e)}`) }
  }
}
