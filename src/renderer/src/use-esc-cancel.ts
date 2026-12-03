import { useEffect, useState, type KeyboardEvent } from 'react'
import { ESC_WINDOW_MS, escPress, type EscArmed } from './esc-cancel'

export interface StopTarget {
  id: string
  /** what the hint says Esc would cancel */
  label?: string
  run: () => void
}

/** escPress wired to a key handler; `armed` drives the hint and expires with the window. */
export function useEscCancel(stop?: StopTarget) {
  const [armed, setArmed] = useState<EscArmed>()
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(undefined), ESC_WINDOW_MS)
    return () => clearTimeout(timer)
  }, [armed])

  /** true when the key was an Esc this used */
  const onKey = (e: KeyboardEvent): boolean => {
    const r = escPress({ key: e.key, composing: e.nativeEvent.isComposing, repeat: e.repeat, now: Date.now(), target: stop?.id, armed })
    if (r.action === 'none') return false
    e.preventDefault()
    setArmed(r.action === 'arm' ? r.armed : undefined)
    if (r.action === 'cancel') stop?.run()
    return true
  }

  return { onKey, armed: !!armed && armed.target === stop?.id }
}
