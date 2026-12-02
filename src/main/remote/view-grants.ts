// Folders of this machine the user allowed a paired device to view. Directory is injected so tests need no Electron.
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import { join } from 'node:path'
import { keepCorrupt, writeAtomic } from '../atomic-write.ts'

export interface Grant {
  id: string
  /** the folder's real path */
  dir: string
  /** the folder as it was confirmed (may go through a link) */
  asked: string
  /** dev:ino when granted: another folder put at the same path is not this one */
  identity: string
  /** public key of the one device that may read it */
  deviceId: string
  at: string
}

const FIELDS = ['id', 'dir', 'asked', 'identity', 'deviceId', 'at'] as const
const isGrant = (v: unknown): v is Grant =>
  typeof v === 'object' && v !== null && FIELDS.every(k => typeof (v as Record<string, unknown>)[k] === 'string')

export class ViewGrants {
  private readonly file: string
  private grants: Grant[]

  constructor(dir: string) {
    fs.mkdirSync(dir, { recursive: true })
    this.file = join(dir, 'remote-view-grants.json')
    this.grants = this.load()
  }

  private load(): Grant[] {
    try {
      const v: unknown = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      if (Array.isArray(v)) return v.filter(isGrant)
    } catch { /* missing or corrupt */ }
    keepCorrupt(this.file)
    return []
  }

  /** written first: a grant that could not be saved does not exist */
  private save(next: Grant[]): void {
    writeAtomic(this.file, JSON.stringify(next, null, 2), 0o600)
    this.grants = next
  }

  list(deviceId?: string): Grant[] {
    return this.grants.filter(g => deviceId === undefined || g.deviceId === deviceId).map(g => ({ ...g }))
  }

  /** Granting the same folder to the same device again replaces the entry. */
  add(g: Omit<Grant, 'id' | 'at'>): Grant {
    const next: Grant = { ...g, id: randomUUID(), at: new Date().toISOString() }
    this.save([...this.grants.filter(x => !(x.deviceId === g.deviceId && x.dir === g.dir)), next])
    return { ...next }
  }

  revoke(id: string): void {
    if (this.grants.some(g => g.id === id)) this.save(this.grants.filter(g => g.id !== id))
  }

  /** Drops the grants of devices that are no longer paired. */
  keepDevices(deviceIds: Set<string>): void {
    if (this.grants.some(g => !deviceIds.has(g.deviceId))) this.save(this.grants.filter(g => deviceIds.has(g.deviceId)))
  }
}
