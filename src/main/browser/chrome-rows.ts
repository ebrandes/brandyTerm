// Rows of Chrome's databases turned into what the internal browser stores. Pure.
import { cookieValue, decryptV10 } from './chrome-crypto.ts'
import { originOf, type SavedLogin } from './password-store.ts'

/** seconds between 1601 (Chrome's epoch) and 1970. In SQL: microseconds do not fit a JS number. */
export const COOKIE_SQL =
  'SELECT host_key AS host, name, value, hex(encrypted_value) AS encrypted, path, is_secure AS secure, is_httponly AS httpOnly, ' +
  'samesite AS sameSite, CASE WHEN has_expires = 1 THEN expires_utc / 1000000 - 11644473600 ELSE 0 END AS expires, ' +
  'top_frame_site_key AS partition FROM cookies'

export const LOGIN_SQL =
  'SELECT origin_url AS url, username_value AS username, hex(password_value) AS encrypted FROM logins ' +
  'WHERE blacklisted_by_user = 0 AND length(password_value) > 0'

export interface CookieRow {
  host: string
  name: string
  value: string
  encrypted: string
  path: string
  secure: number
  httpOnly: number
  sameSite: number
  expires: number
  partition?: string
}

export interface LoginRow {
  url: string
  username: string
  encrypted: string
}

export interface CookieInput {
  url: string
  name: string
  value: string
  domain?: string
  path: string
  secure: boolean
  httpOnly: boolean
  sameSite: 'unspecified' | 'no_restriction' | 'lax' | 'strict'
  expirationDate?: number
}

const SAME_SITE: Record<number, CookieInput['sameSite']> = { 0: 'no_restriction', 1: 'lax', 2: 'strict' }

/** null: expired, partitioned (Electron cannot set those) or unreadable with this key */
export function toCookie(row: CookieRow, key: Buffer, dbVersion: number, nowSeconds: number): CookieInput | null {
  if (row.partition) return null
  if (row.expires && row.expires <= nowSeconds) return null
  let value: string | null = row.value
  if (row.encrypted) {
    const plain = decryptV10(Buffer.from(row.encrypted, 'hex'), key)
    value = plain ? cookieValue(plain, row.host, dbVersion) : null
  }
  if (value === null) return null
  const secure = row.secure === 1
  const host = row.host.replace(/^\./, '')
  return {
    url: `${secure ? 'https' : 'http'}://${host}${row.path}`,
    name: row.name,
    value,
    // without a domain the cookie stays host-only, as in Chrome (and as __Host- cookies require)
    ...(row.host.startsWith('.') ? { domain: row.host } : {}),
    path: row.path,
    secure,
    httpOnly: row.httpOnly === 1,
    sameSite: SAME_SITE[row.sameSite] ?? 'unspecified',
    ...(row.expires ? { expirationDate: row.expires } : {})
  }
}

export function toLogin(row: LoginRow, key: Buffer): SavedLogin | null {
  const origin = originOf(row.url)
  if (!origin) return null
  const plain = decryptV10(Buffer.from(row.encrypted, 'hex'), key)
  const password = plain?.toString('utf8')
  return password ? { origin, username: row.username, password } : null
}
