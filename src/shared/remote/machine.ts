export type MachineOs = 'mac' | 'windows' | 'linux'

export interface MachineInfo {
  id: string
  name: string
  os: MachineOs
}

export function osOf(platform: string): MachineOs {
  if (platform === 'darwin') return 'mac'
  if (platform === 'win32') return 'windows'
  return 'linux'
}

const FALLBACK: Record<MachineOs, string> = { mac: 'Mac', windows: 'PC Windows', linux: 'PC Linux' }

export function defaultName(hostname: string, os: MachineOs): string {
  const name = hostname.trim().replace(/\.local$/i, '')
  return name || FALLBACK[os]
}

/** who is on the other end of a channel: a computer, or the web page on a phone */
export interface PeerInfo {
  id: string
  name: string
  os: MachineOs | 'phone'
}

/** client: may control this machine; host: this machine controls it. Trust is directional. */
export type TrustRole = 'client' | 'host'

export interface TrustedDevice {
  pub: string
  role: TrustRole
  machineId: string
  name: string
  os: MachineOs | 'phone'
  addedAt: string
  lastSeen?: string
  terminal: boolean
  /** may see and drive this machine's internal browser */
  browser: boolean
}

/** A paired machine this one dials, as the renderer sees it. */
export interface RemoteHostInfo {
  machine: MachineInfo
  online: boolean
  /** offline since, ISO */
  since?: string
  address?: string
  error?: string
}

/** What the computer shows to pair a phone: the QR address and the characters typed on the phone. */
export interface PhonePairing {
  url: string
  typed: string
  /** ip:port in the QR */
  address: string
}

/** A host seen by mDNS that is not paired yet. */
export interface DiscoveredHost {
  name: string
  os: MachineOs
  address: string
  machineId: string
}
