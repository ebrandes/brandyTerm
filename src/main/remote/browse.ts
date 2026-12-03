import type { DiscoveredHost, MachineOs } from '../../shared/remote/machine.ts'
import { isPrivateIPv4 } from './lan.ts'
import { lanBonjour, log } from './mdns.ts'

const OSES: string[] = ['mac', 'windows', 'linux']

interface Svc { name: string; port: number; addresses?: string[]; txt?: unknown }

/** A service as a host, or null: needs an id, a known os and a private IPv4 (never a tunnel or public address). */
export function toDiscovered(s: Svc): DiscoveredHost | null {
  const txt = (s.txt ?? {}) as Record<string, unknown>
  const id = txt.id
  const os = txt.os
  if (typeof id !== 'string' || !id || typeof os !== 'string' || !OSES.includes(os)) return null
  const ip = (s.addresses ?? []).find(isPrivateIPv4)
  if (!ip || !Number.isInteger(s.port) || s.port < 1 || s.port > 65535) return null
  return { name: s.name, os: os as MachineOs, address: `${ip}:${s.port}`, machineId: id }
}

export interface BrowseHandle { stop(): void }
export type Browse = (onUp: (h: DiscoveredHost) => void, onDown: (machineId: string) => void) => BrowseHandle

/** how often the question is asked again while browsing */
export const BROWSE_ASK_MS = 5_000

interface Browser { on(event: string, fn: (s: Svc) => void): unknown; update(): void }
interface Finder { find(opts: { type: string }): unknown; destroy(): void }
export interface AskTimers {
  setInterval(fn: () => void, ms: number): unknown
  clearInterval(handle: unknown): void
}

const realTimers: AskTimers = {
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: h => clearInterval(h as ReturnType<typeof setInterval>)
}

/** The browser over the Bonjour `open` gives. bonjour-service asks only once, and an announcer goes
 * quiet for minutes between announcements, so the question is repeated: multicast gets lost on Wi-Fi. */
export function browseWith(open: () => Finder | null, timers: AskTimers = realTimers): Browse {
  return (onUp, onDown) => {
    let bonjour: Finder | null = null
    let asking: unknown
    try {
      bonjour = open()
      if (!bonjour) return { stop() {} }
      const browser = bonjour.find({ type: 'brandyterm' }) as Browser
      browser.on('error', log)
      browser.on('up', s => { const h = toDiscovered(s); if (h) onUp(h) })
      browser.on('down', s => {
        const id = (s.txt as { id?: unknown } | undefined)?.id
        if (typeof id === 'string') onDown(id)
      })
      asking = timers.setInterval(() => { try { browser.update() } catch (e) { log(e) } }, BROWSE_ASK_MS)
    } catch (e) {
      log(e)
    }
    return {
      stop() {
        if (asking !== undefined) timers.clearInterval(asking)
        asking = undefined
        try { bonjour?.destroy() } catch (e) { log(e) }
        bonjour = null
      }
    }
  }
}

/** Browses `_brandyterm._tcp` on the LAN interface only. Never throws; failures only disable discovery. */
export const browseMdns: Browse = browseWith(() => lanBonjour() as Finder | null)
