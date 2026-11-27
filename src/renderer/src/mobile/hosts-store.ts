// The computers this phone is paired with.
import type { MachineInfo } from '../../../shared/remote/machine.ts'
import type { KeyStore } from './identity.ts'

export interface SavedHost {
  /** the computer's public key, base64 */
  pub: string
  /** ip:port */
  address: string
  machine: MachineInfo
}

const SLOT = 'brandy.phone.hosts'

const isHost = (v: unknown): v is SavedHost => {
  const h = v as Partial<SavedHost> | null
  return typeof h?.pub === 'string' && typeof h.address === 'string' &&
    typeof h.machine?.id === 'string' && typeof h.machine.name === 'string'
}

export function loadHosts(store: KeyStore): SavedHost[] {
  try {
    const v: unknown = JSON.parse(store.getItem(SLOT) ?? '[]')
    return Array.isArray(v) ? v.filter(isHost) : []
  } catch {
    return []
  }
}

function keep(store: KeyStore, hosts: SavedHost[]): SavedHost[] {
  store.setItem(SLOT, JSON.stringify(hosts))
  return hosts
}

/** adds the computer, or replaces it when paired again */
export function saveHost(store: KeyStore, host: SavedHost): SavedHost[] {
  const all = loadHosts(store)
  const at = all.findIndex(h => h.machine.id === host.machine.id)
  return keep(store, at < 0 ? [...all, host] : all.with(at, host))
}

export const removeHost = (store: KeyStore, machineId: string): SavedHost[] =>
  keep(store, loadHosts(store).filter(h => h.machine.id !== machineId))
