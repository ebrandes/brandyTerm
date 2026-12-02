// Media made by commands while a run is still going: a bounded, asynchronous look at the project folder,
// at most once per interval per run. Pure: no Electron here.
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { mediaMime } from '../shared/media-kinds.ts'
import { MAX_DEPTH, MAX_ENTRIES, MAX_FOUND, SKIP } from './artifact-media.ts'

const EVERY_MS = 15_000
/** lets a burst of tool calls end before looking */
const SETTLE_MS = 500
/** file systems round modification times */
const SLACK_MS = 2000
/** an image sequence (render frames) must not take every place */
const MAX_PER_DIR = 12

/** The newest media under `root` changed since `sinceMs`, oldest first. Links are not followed. */
export async function scanMedia(root: string, sinceMs: number): Promise<string[]> {
  const found: { path: string; at: number }[] = []
  let seen = 0
  const walk = async (dir: string, depth: number): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
    const here: typeof found = []
    const below: string[] = []
    for (const e of entries) {
      if (++seen > MAX_ENTRIES) break
      if (e.name.startsWith('.')) continue
      const path = join(dir, e.name)
      if (e.isDirectory()) {
        if (depth < MAX_DEPTH && !SKIP.has(e.name)) below.push(path)
      } else if (e.isFile() && mediaMime(e.name)) {
        const st = await stat(path).catch(() => null)
        if (st && st.mtimeMs >= sinceMs) here.push({ path, at: st.mtimeMs })
      }
    }
    found.push(...here.sort((a, b) => b.at - a.at).slice(0, MAX_PER_DIR))
    for (const sub of below) if (seen <= MAX_ENTRIES) await walk(sub, depth + 1)
  }
  await walk(root, 0)
  return found
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_FOUND)
    .reverse()
    .map((f) => f.path)
}

export interface ScannerOpts {
  root: string
  /** start of the run */
  since: number
  /** the plan step now: kept from the first request a scan answers */
  step: () => string | undefined
  apply: (paths: string[], step: string | undefined) => void
  everyMs?: number
  settleMs?: number
  scan?: typeof scanMedia
}

/**
 * `poke` after each tool call. One scan at a time, at most one per interval; a request that comes too soon
 * is answered when the interval ends, so a file never waits for the next call (a long command may follow).
 */
export function mediaScanner({ root, since, step, apply, everyMs = EVERY_MS, settleMs = SETTLE_MS, scan = scanMedia }: ScannerOpts) {
  let from = since
  let last = -Infinity
  let timer: NodeJS.Timeout | null = null
  let running = false
  let stopped = false
  let asked: { step: string | undefined } | null = null

  const schedule = (): void => {
    if (stopped || running || timer || !asked) return
    timer = setTimeout(() => void run(), Math.max(settleMs, last + everyMs - Date.now()))
    timer.unref?.()
  }
  const run = async (): Promise<void> => {
    timer = null
    const request = asked!
    asked = null
    running = true
    last = Date.now()
    try {
      // only what changed since the previous look: the same files do not come back
      const paths = await scan(root, from - SLACK_MS)
      from = last
      if (!stopped && paths.length) apply(paths, request.step)
    } catch (e) {
      console.error('[media]', e)
    }
    running = false
    schedule()
  }

  return {
    poke(): void {
      asked ??= { step: step() }
      schedule()
    },
    stop(): void {
      stopped = true
      if (timer) clearTimeout(timer)
      timer = null
    }
  }
}
