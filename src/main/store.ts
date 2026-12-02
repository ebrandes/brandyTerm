import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs'
import { dirname } from 'node:path'
import type { GeneralChatState } from '../shared/general-chat.ts'
import type { Project } from '../shared/types.ts'

/**
 * Longest a change waits to be written. Changes within the wait go in the same write (the timer is not
 * restarted, so a busy app still writes at this pace); quitting flushes right away.
 */
export const WRITE_DELAY_MS = 1500

export interface Persisted {
  version: 1
  projects: Project[]
  general?: GeneralChatState
}

/** Writes and flushes to disk before returning. */
export function writeDurably(file: string, text: string): void {
  const fd = openSync(file, 'w')
  try {
    writeSync(fd, text, null, 'utf8')
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

/** Snapshot persistence behind a tiny interface so SQLite can replace it later. */
export class JsonStore {
  private timer: NodeJS.Timeout | null = null
  private pending: (() => Persisted) | null = null

  readonly file: string
  /** measurement hook (BRANDY_PERF) */
  onFlush?: (chars: number, ms: number) => void

  constructor(file: string) {
    this.file = file
  }

  load(): Persisted | null {
    const unreadable: string[] = []
    for (const f of [this.file, this.file + '.bak']) {
      if (!existsSync(f)) continue
      try {
        const data = JSON.parse(readFileSync(f, 'utf8')) as Persisted
        if (data.version === 1 && Array.isArray(data.projects)) {
          // a bad main file must not be rotated over the good backup on the next write
          for (const bad of unreadable) this.quarantine(bad)
          return data
        }
      } catch {
        // try the backup next
      }
      unreadable.push(f)
    }
    // nothing usable: move the unreadable copies aside so the next write cannot destroy them
    for (const bad of unreadable) this.quarantine(bad)
    return null
  }

  /** Renames a file that could not be read to a name no write ever reuses, so it can be recovered by hand. */
  private quarantine(f: string): void {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    try {
      renameSync(f, `${f}.corrupt-${stamp}`)
    } catch {
      // leaving it in place is the same as before
    }
  }

  schedule(snapshot: () => Persisted): void {
    this.pending = snapshot
    if (this.timer) return
    this.timer = setTimeout(() => this.flush(), WRITE_DELAY_MS)
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const snap = this.pending?.()
    this.pending = null
    if (!snap) return
    const startedAt = performance.now()
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = this.file + '.tmp'
    const json = JSON.stringify(snap)
    // the data must reach the disk before the rename: a power cut otherwise leaves a renamed file full of zeros
    writeDurably(tmp, json)
    if (existsSync(this.file)) {
      try {
        renameSync(this.file, this.file + '.bak')
      } catch {
        // backup is best effort
      }
    }
    renameSync(tmp, this.file)
    this.onFlush?.(json.length, performance.now() - startedAt)
  }
}
