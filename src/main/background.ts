import type { Engine } from './engine.ts'
import { appSettings } from './settings.ts'
import { KeepAwake } from './keep-awake.ts'
import { startIdleCompact } from './idle-compact.ts'
import { startWatchdog } from './thread-watchdog.ts'
import { DEFAULT_IDLE_COMPACT } from '../shared/idle.ts'

/** Wires keep-awake (on every engine change) to the app settings, plus the timers: idle compaction and the stuck-thread watcher. */
export function startBackground(e: Engine): () => void {
  const awake = new KeepAwake()
  const syncAwake = () => awake.sync(e.state.projects, appSettings().keepAwake !== false)
  e.on('change', syncAwake)
  syncAwake()
  const stopIdle = startIdleCompact(e, () => ({ ...DEFAULT_IDLE_COMPACT, ...appSettings().idleCompact }))
  const stopWatch = startWatchdog(e)
  return () => {
    stopWatch()
    stopIdle()
    awake.sync([], false)
  }
}
