import { useCallback, useEffect, useRef, useState } from 'react'
import type { DetectedProc } from '../../shared/proc-attribution.ts'
import { api } from './api'

const EVERY_MS = 5_000
/** each read runs the system's process and port listing: slower while the user is in another window */
const UNFOCUSED_EVERY_MS = 15_000

/**
 * Polls what runs for the project, only while the window is visible: a hidden app scans nothing.
 * Visible but not focused it polls less often, and reads at once when focus returns.
 */
export function useDetectedProcs(projectId: string): { list: DetectedProc[]; refresh: () => void } {
  const readNow = useRef<(force: boolean) => void>(() => {})
  const [found, setFound] = useState<{ id: string; list: DetectedProc[] }>({ id: projectId, list: [] })

  useEffect(() => {
    let stopped = false
    let busy = false
    let latest = 0
    let readAt = 0
    const read = async (force = false) => {
      if ((busy && !force) || document.visibilityState !== 'visible') return
      busy = true
      readAt = Date.now()
      const turn = ++latest
      try {
        const list = await api.detectedProcesses(projectId)
        // same answer: keep the old object, so nothing re-renders
        // a forced read may overtake a poll: the older answer is dropped
        if (!stopped && turn === latest) setFound((old) => (old.id === projectId && JSON.stringify(old.list) === JSON.stringify(list) ? old : { id: projectId, list }))
      } catch {
        // best effort: the next tick tries again
      } finally {
        busy = false
      }
    }
    readNow.current = (force) => void read(force)
    void read()
    const timer = setInterval(() => {
      // half a tick of slack: the timer fires a little early or late
      if (document.hasFocus() || Date.now() - readAt >= UNFOCUSED_EVERY_MS - EVERY_MS / 2) void read()
    }, EVERY_MS)
    const onVisible = () => void read()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [projectId])

  // never show the previous project's list while the new one loads
  const refresh = useCallback(() => readNow.current(true), [])
  return { list: found.id === projectId ? found.list : [], refresh }
}
