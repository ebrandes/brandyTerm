import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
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
    for (const f of [this.file, this.file + '.bak']) {
      try {
        if (!existsSync(f)) continue
        const data = JSON.parse(readFileSync(f, 'utf8')) as Persisted
        if (data.version === 1 && Array.isArray(data.projects)) return data
      } catch {
        // try the backup next
      }
    }
    return null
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
    writeFileSync(tmp, json, 'utf8')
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
