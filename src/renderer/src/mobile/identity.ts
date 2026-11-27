// Who this phone is: a key and an id kept in the page's storage. The page comes over plain HTTP, so there is no
// crypto.subtle or randomUUID here: only @noble (which uses getRandomValues).
import { randomBytes } from '@noble/hashes/utils'
import { fromB64, newKeyPair, toB64, type KeyPair } from '../../../shared/remote/crypto.ts'
import type { PeerInfo } from '../../../shared/remote/machine.ts'

export interface KeyStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface Identity { key: KeyPair; me: PeerInfo }

const SLOT = 'brandy.phone.identity'

export function uuid(): string {
  const b = randomBytes(16)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

function stored(text: string | null): { id: string; key: KeyPair } | null {
  try {
    const v = JSON.parse(text ?? '') as { id?: unknown; pub?: unknown; priv?: unknown }
    if (typeof v.id !== 'string' || typeof v.pub !== 'string' || typeof v.priv !== 'string') return null
    const key = { pub: fromB64(v.pub), priv: fromB64(v.priv) }
    return key.pub.length === 32 && key.priv.length === 32 ? { id: v.id, key } : null
  } catch {
    return null
  }
}

export function loadIdentity(store: KeyStore, name = 'Celular'): Identity {
  let found = stored(store.getItem(SLOT))
  if (!found) {
    found = { id: uuid(), key: newKeyPair() }
    store.setItem(SLOT, JSON.stringify({ id: found.id, pub: toB64(found.key.pub), priv: toB64(found.key.priv) }))
  }
  return { key: found.key, me: { id: found.id, name, os: 'phone' } }
}

/** "iPhone", "Android" or "Celular": how the computer lists this device */
export function phoneName(userAgent: string): string {
  if (/iPhone/.test(userAgent)) return 'iPhone'
  if (/iPad/.test(userAgent)) return 'iPad'
  if (/Android/.test(userAgent)) return 'Android'
  return 'Celular'
}
