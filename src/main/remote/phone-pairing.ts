// What "Parear celular" shows, and the computers a paired phone can add. No Electron (client-ipc.ts wires it).
import type { DiscoveredHost, PhonePairing, RemoteHostInfo } from '../../shared/remote/machine.ts'
import { phoneLink } from '../../shared/remote/phone-link.ts'
import { parseAddress } from './ws-dial.ts'

export interface PhonePairingDeps {
  server: { openPairing(): string; port(): number }
  /** this machine's public key, which the QR hands to the phone */
  pub: Uint8Array
  /** private IPv4 addresses of the LAN interfaces */
  addresses: string[]
}

export function openPhonePairing(d: PhonePairingDeps): PhonePairing {
  const address = d.addresses[0]
  if (!address) throw new Error('Nenhuma rede local encontrada')
  const code = d.server.openPairing()
  return { ...phoneLink(address, d.server.port(), d.pub, code), address: `${address}:${d.server.port()}` }
}

/** The other computers this one knows on the LAN, paired with it or only seen: name, Mac/Windows and address. */
export function peerList(paired: RemoteHostInfo[], seen: DiscoveredHost[]): DiscoveredHost[] {
  const out = new Map<string, DiscoveredHost>()
  for (const h of paired) {
    if (h.address && parseAddress(h.address)) {
      out.set(h.machine.id, { machineId: h.machine.id, name: h.machine.name, os: h.machine.os, address: h.address })
    }
  }
  for (const h of seen) out.set(h.machineId, h)
  return [...out.values()]
}
