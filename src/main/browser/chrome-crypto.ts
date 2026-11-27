// Chrome's "v10" values on macOS: AES-128-CBC with a key derived from the Keychain's "Chrome Safe Storage".
import { createDecipheriv, createHash, pbkdf2Sync } from 'node:crypto'

export const deriveMacKey = (secret: string): Buffer => pbkdf2Sync(secret, 'saltysalt', 1003, 16, 'sha1')

/** the raw plain bytes, or null for another format or a key that does not fit */
export function decryptV10(value: Buffer, key: Buffer): Buffer | null {
  if (value.length < 19 || value.subarray(0, 3).toString('latin1') !== 'v10') return null
  try {
    const d = createDecipheriv('aes-128-cbc', key, Buffer.alloc(16, ' '))
    return Buffer.concat([d.update(value.subarray(3)), d.final()])
  } catch {
    return null
  }
}

/** from database version 24 on, a cookie's plain value starts with the SHA-256 of its host */
export function cookieValue(plain: Buffer, host: string, dbVersion: number): string | null {
  if (dbVersion < 24) return plain.toString('utf8')
  const bound = createHash('sha256').update(host).digest()
  return plain.length >= 32 && plain.subarray(0, 32).equals(bound) ? plain.subarray(32).toString('utf8') : null
}
