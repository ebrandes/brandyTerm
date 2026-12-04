import { useEffect, useState } from 'react'
import type { RemoteStatus } from '../../../shared/remote/status.ts'
import { api } from '../api'

/** What the server really does (the switch only says what was asked): asked again on a change and while on. */
export function useRemoteStatus(enabled: boolean, port: number): RemoteStatus {
  const [status, setStatus] = useState<RemoteStatus>({ state: 'off' })
  useEffect(() => {
    let alive = true
    const load = () => void api.remote.status().then((s) => alive && setStatus(s)).catch(() => {})
    load()
    const t = enabled ? setInterval(load, 3000) : undefined
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [enabled, port])
  return status
}
