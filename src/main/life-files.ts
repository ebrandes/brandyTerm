import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** dependencies and caches are not the run's output (hidden folders are skipped too) */
const SKIP = new Set(['node_modules', 'target', 'vendor', 'Pods', '__pycache__'])
const MAX_DEPTH = 4
const MAX_ENTRIES = 2_000
/** a date further ahead than this was copied from elsewhere, not written now */
const SKEW_MS = 5_000

/**
 * Whether some file under `root` was written after `since`: a render or a download growing.
 * Shallow folders go first, it stops at the first hit and never looks at more than MAX_ENTRIES.
 */
export function wroteSince(root: string, since: number, now: number): boolean {
  let seen = 0
  const queue = [{ dir: root, depth: 0 }]
  for (let i = 0; i < queue.length; i++) {
    const { dir, depth } = queue[i]
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      continue
    }
    for (const name of names) {
      if (++seen > MAX_ENTRIES) return false
      if (name.startsWith('.')) continue
      const path = join(dir, name)
      let st
      try {
        st = statSync(path)
      } catch {
        continue
      }
      if (st.isDirectory()) {
        if (depth < MAX_DEPTH && !SKIP.has(name)) queue.push({ dir: path, depth: depth + 1 })
      } else if (st.isFile() && st.mtimeMs > since && st.mtimeMs <= now + SKEW_MS) return true
    }
  }
  return false
}
