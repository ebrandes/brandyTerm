import { useEffect, useState } from 'react'
import { sameStatus, type RemoteStatus } from '../../../shared/remote/status.ts'
import { api } from '../api'

/** What the server really does (the switch only says what was asked): asked again on a change and while on. */
export function useRemoteStatus(enabled: boolean, port: number): RemoteStatus {
  const [status, setStatus] = useState<RemoteStatus>({ state: 'off' })
  useEffect(() => {
    let alive = true
    // an unchanged answer keeps the old object, so the App does not re-render every 3 s
    const load = () => void api.remote.status().then((s) => alive && setStatus((p) => (sameStatus(p, s) ? p : s))).catch(() => {})
    load()
    const t = enabled ? setInterval(load, 3000) : undefined
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [enabled, port])
  return status
}
