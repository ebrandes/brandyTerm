import type { EventEmitter } from 'node:events'
import os from 'node:os'
import { Bonjour } from 'bonjour-service'
import type { HostDeps } from './server.ts'
import { adapterDescriptions } from './adapters.ts'
import { lanAddresses } from './lan.ts'

interface Rec { name: string; type: string; ttl?: number; data?: unknown }

/** the addresses the host server accepts (lan.ts), with the adapter descriptions it loaded at start */
const lan = (): string[] => lanAddresses(os.networkInterfaces(), adapterDescriptions())

/** Replaces every address record with the LAN addresses only (no VPN/tunnel IP is multicast). */
export function lanOnlyRecords(records: Rec[], host: string, addrs: string[]): Rec[] {
  return [
    ...records.filter(r => r.type !== 'A' && r.type !== 'AAAA'),
    ...addrs.map(data => ({ name: host, type: 'A', ttl: 120, data }))
  ]
}

/** Socket options that keep mDNS on the LAN: the group is joined and multicast sent on the first LAN
 * interface only (never a VPN or tunnel). No LAN address: null, and no mDNS socket at all. */
export function mdnsOptions(lan: string[]): { interface: string; bind: string } | null {
  return lan.length ? { interface: lan[0], bind: '0.0.0.0' } : null
}

export const log = (e: unknown): void => console.error('[remote] mDNS:', e instanceof Error ? e.message : e)

/** A Bonjour bound to the LAN interface, or null when there is none. Throws like `new Bonjour`. */
export function lanBonjour(): Bonjour | null {
  const opts = mdnsOptions(lan())
  if (!opts) return null
  // the typings only list service fields; these go to multicast-dns
  const bonjour = new Bonjour(opts as unknown as ConstructorParameters<typeof Bonjour>[0], log)
  // multicast-dns emits 'error' (EACCES, EADDRINUSE...) on its socket: an unhandled one would crash the app
  ;(bonjour as unknown as { server?: { mdns?: EventEmitter } }).server?.mdns?.on('error', log)
  return bonjour
}

/** how often an announcement checks that the machine still has the address it was opened on */
export const ADDRESS_CHECK_MS = 10_000

interface Announced { host: string; records: () => unknown[] }
interface Announcer {
  publish(opts: { name: string; type: string; port: number; txt: Record<string, string> }): unknown
  unpublishAll(): void
  destroy(): void
}
export interface CheckTimers {
  setInterval(fn: () => void, ms: number): unknown
  clearInterval(handle: unknown): void
}

const realTimers: CheckTimers = {
  setInterval: (fn, ms) => setInterval(fn, ms).unref(),
  clearInterval: h => clearInterval(h as ReturnType<typeof setInterval>)
}

/** The announcement over the Bonjour `open` gives. Its socket stays on the address it was opened with,
 * so when the router hands out another one it is closed and opened again. */
export function publishWith(
  open: () => Announcer | null, addrs: () => string[], timers: CheckTimers = realTimers
): NonNullable<HostDeps['publish']> {
  return info => {
    let bonjour: Announcer | null = null
    let at = ''
    const close = (): void => {
      try { bonjour?.unpublishAll(); bonjour?.destroy() } catch (e) { log(e) }
      bonjour = null
    }
    const announce = (): void => {
      at = addrs()[0] ?? ''
      try {
        bonjour = open()
        if (!bonjour) return
        const svc = bonjour.publish({ name: info.name, type: 'brandyterm', port: info.port, txt: info.txt }) as Announced
        // records() runs after the probe, so this override is in place before anything is announced
        const original = svc.records.bind(svc) as () => Rec[]
        svc.records = () => lanOnlyRecords(original(), svc.host, addrs())
      } catch (e) {
        log(e)
      }
    }
    announce()
    const check = timers.setInterval(() => {
      if ((addrs()[0] ?? '') === at) return
      close()
      announce()
    }, ADDRESS_CHECK_MS)
    return {
      stop() {
        timers.clearInterval(check)
        close()
      }
    }
  }
}

/** Announces the host on the LAN as `_brandyterm._tcp`. Never throws; failures only disable discovery. */
export const publishMdns: NonNullable<HostDeps['publish']> = publishWith(() => lanBonjour() as Announcer | null, lan)
