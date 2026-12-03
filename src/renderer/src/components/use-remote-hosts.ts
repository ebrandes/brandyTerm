// The paired machines this one dials, kept up to date by the main process's pushes.
import { useEffect, useState } from 'react'
import type { RemoteHostInfo } from '../../../shared/remote/machine.ts'
import { api } from '../api'

export function useRemoteHosts(): RemoteHostInfo[] {
  const [hosts, setHosts] = useState<RemoteHostInfo[]>([])
  useEffect(() => {
    let alive = true
    const off = api.remote.onHosts(setHosts)
    void api.remote.hosts().then((h) => alive && setHosts(h)).catch(() => {})
    return () => {
      alive = false
      off()
    }
  }, [])
  return hosts
}
