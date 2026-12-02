// The host's side of a pairing that holds both ways: where and whom to dial back.
import { diagLog } from '../diag-log.ts'
import type { MachineInfo } from '../../shared/remote/machine.ts'
import { errorText } from './diag.ts'
import type { PairedPeer } from './host-pairing.ts'
import { parseAddress } from './ws-dial.ts'

export interface MutualPeer { pub: string; machine: MachineInfo; address: string }

/** `ip:port` of the pairing connection's peer, only when it is a private IPv4 (::ffff: stripped). */
export function mutualDialAddress(remote: string, port: number): string | null {
  return parseAddress(`${remote.replace(/^::ffff:/i, '')}:${port}`)
}

/** The pairing already went through: a failure here is logged, never thrown into the socket handler. */
export function notifyMutual(onMutual: (peer: MutualPeer) => void, peer: PairedPeer, address: string): void {
  try { onMutual({ pub: peer.pub, machine: peer.machine, address }) } catch (error) {
    diagLog('remote', 'error', 'falha ao parear de volta', { host: peer.machine.name, address, error: errorText(error) })
  }
}
