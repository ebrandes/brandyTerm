// One live connection per paired computer.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Identity } from './identity.ts'
import type { SavedHost } from './hosts-store.ts'
import { HostLink } from './link.ts'
import { webSocket } from './socket.ts'

const keyOf = (h: SavedHost): string => `${h.machine.id}|${h.address}|${h.pub}`

const open = (host: SavedHost, identity: Identity): HostLink =>
  new HostLink(host, identity, {
    dial: address => webSocket(address),
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: handle => window.clearTimeout(handle as number)
  })

/** in the order of the saved list */
export function useLinks(hosts: SavedHost[], identity: Identity): HostLink[] {
  const alive = useRef(new Map<string, HostLink>())
  const [links, setLinks] = useState<HostLink[]>([])
  useEffect(() => {
    const map = alive.current
    const wanted = new Set(hosts.map(keyOf))
    for (const [key, link] of map) {
      if (wanted.has(key)) continue
      link.stop()
      map.delete(key)
    }
    const next = hosts.map(h => map.get(keyOf(h)) ?? open(h, identity))
    next.forEach((link, i) => map.set(keyOf(hosts[i]), link))
    next.forEach(link => link.start())
    setLinks(next)
  }, [hosts, identity])
  useEffect(() => {
    // phones suspend the page in the background: try again as soon as it comes back
    const onShow = (): void => {
      if (document.visibilityState === 'visible') for (const link of alive.current.values()) link.retryNow()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [])
  return links
}

/** re-renders the caller whenever the connection or the computer's state changes */
export function useLink(link: HostLink): HostLink {
  useSyncExternalStore(cb => link.subscribe(cb), () => link.version)
  return link
}
