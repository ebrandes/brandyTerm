// Keeps the skills lists current without polling: shallow watches on the few folders an install touches,
// debounced, plus now() for the window's focus and the refresh button. Free of electron.
import { statSync, watch, type FSWatcher } from 'node:fs'
import { join } from 'node:path'

export interface WatchTarget {
  dir: string
  /** only this entry of the folder matters; any other change is ignored */
  file?: string
}

/**
 * ~/.claude itself stays out: Claude Code writes there all the time. A skill linked from ~/.agents
 * still shows up, as the link is created in ~/.claude/skills.
 */
export const skillTargets = (claudeHome: string): WatchTarget[] => [
  { dir: join(claudeHome, 'plugins'), file: 'installed_plugins.json' },
  { dir: join(claudeHome, 'skills') },
  { dir: join(claudeHome, 'commands') },
]

export interface AutoRefreshDeps {
  targets: WatchTarget[]
  /** reads the disk again into the app's state */
  reload: () => void
  /** what the screen shows, to compare before and after a reload */
  snapshot: () => string
  publish: () => void
  onError?: (error: unknown) => void
  debounceMs?: number
}

export interface AutoRefresh {
  /** reloads right away and publishes if something changed */
  now: () => void
  close: () => void
}

export function createAutoRefresh(d: AutoRefreshDeps): AutoRefresh {
  const watching = new Map<string, { watcher: FSWatcher; ino: number }>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let closed = false

  const drop = (dir: string) => {
    watching.get(dir)?.watcher.close()
    watching.delete(dir)
  }
  const later = () => {
    clearTimeout(timer)
    timer = setTimeout(now, d.debounceMs ?? 500)
  }
  /** (re)arms the folders that exist: one created or recreated since the last time is picked up */
  const arm = () => {
    for (const { dir, file } of d.targets) {
      try {
        const { ino } = statSync(dir)
        if (watching.get(dir)?.ino === ino) continue
        drop(dir)
        const watcher = watch(dir, { persistent: false }, (_event, name) => {
          if (!file || !name || name === file) later()
        })
        // Windows reports a deleted folder as an error; the next reload arms it again
        watcher.on('error', () => drop(dir))
        watching.set(dir, { watcher, ino })
      } catch (error) {
        drop(dir)
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') d.onError?.(error)
      }
    }
  }
  function now(): void {
    clearTimeout(timer)
    if (closed) return
    arm()
    try {
      const before = d.snapshot()
      d.reload()
      if (d.snapshot() !== before) d.publish()
    } catch (error) {
      // runs from a timer: a throw here would take the main process down
      d.onError?.(error)
    }
  }
  arm()
  return {
    now,
    close: () => {
      closed = true
      clearTimeout(timer)
      for (const dir of [...watching.keys()]) drop(dir)
    },
  }
}
