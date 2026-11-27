// The QR code of phone pairing: the page address plus, in the fragment (never sent over HTTP), the host key and part of
// the one-time code. The rest of the code is typed from the computer's screen. Pure: Node and browser.
import { fromB64, toB64 } from './crypto.ts'
import { normalizeCode } from './pairing.ts'

/** characters of the 16-char code that travel in the QR; the other 6 are typed */
export const QR_CHARS = 10
export const TYPED_CHARS = 6

export interface PhoneLink { hpub: Uint8Array; qr: string }

const urlSafe = (b: string): string => b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const standard = (s: string): string => s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)

export function phoneLink(address: string, port: number, hpub: Uint8Array, code: string): { url: string; typed: string } {
  const norm = normalizeCode(code)
  if (!norm) throw new Error('Código de pareamento inválido')
  return {
    url: `http://${address}:${port}/m#k=${urlSafe(toB64(hpub))}&c=${norm.slice(0, QR_CHARS)}`,
    typed: norm.slice(QR_CHARS)
  }
}

export function parsePhoneLink(hash: string): PhoneLink | null {
  const q = new URLSearchParams(hash.replace(/^#/, ''))
  const k = q.get('k')
  const qr = q.get('c')
  if (!k || !qr || qr.length !== QR_CHARS) return null
  try {
    const hpub = fromB64(standard(k))
    return hpub.length === 32 ? { hpub, qr } : null
  } catch { return null }
}

/** The full code from the QR part and what was typed; null while it is not a complete valid code. */
export function joinCode(qr: string, typed: string): string | null {
  const rest = typed.replace(/[\s-]+/g, '')
  return rest.length === TYPED_CHARS ? normalizeCode(qr + rest) : null
}
