// The passwords imported from Chrome: one file in userData, encrypted with the OS keychain (safeStorage).
import fs from 'node:fs'
import { dirname } from 'node:path'
import { writeAtomic } from '../atomic-write.ts'
import type { Cipher } from '../connectors/secrets.ts'

export interface SavedLogin {
  origin: string
  username: string
  password: string
}

/** passwords only go to https pages, or to this machine's own http */
export function originOf(url: string): string | null {
  if (!URL.canParse(url)) return null
  const u = new URL(url)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  return u.protocol === 'https:' || (u.protocol === 'http:' && local) ? u.origin : null
}

const keyOf = (l: SavedLogin): string => JSON.stringify([l.origin, l.username])

export class PasswordStore {
  private readonly file: string
  private readonly cipher: Cipher
  /** decrypted once per app run, and only after something asks */
  private cache: SavedLogin[] | null = null

  constructor(file: string, cipher: Cipher) {
    this.file = file
    this.cipher = cipher
  }

  private all(): SavedLogin[] {
    if (this.cache) return this.cache
    if (!fs.existsSync(this.file)) return (this.cache = [])
    try {
      const { data } = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      return (this.cache = JSON.parse(this.cipher.decrypt(data)) as SavedLogin[])
    } catch {
      // no detail: a parse error would quote the decrypted text
      console.error('[browser] arquivo de senhas ilegível')
      return (this.cache = [])
    }
  }

  count(): number {
    return this.all().length
  }

  /** adds, replacing what the same origin and user already had */
  merge(logins: SavedLogin[]): void {
    if (!this.cipher.available()) throw new Error('Criptografia do sistema indisponível; as senhas não foram guardadas.')
    const map = new Map([...this.all(), ...logins].map((l) => [keyOf(l), l]))
    const next = [...map.values()]
    fs.mkdirSync(dirname(this.file), { recursive: true })
    writeAtomic(this.file, JSON.stringify({ data: this.cipher.encrypt(JSON.stringify(next)) }), 0o600)
    this.cache = next
  }

  usernames(url: string): string[] {
    const origin = originOf(url)
    return origin ? this.all().filter((l) => l.origin === origin).map((l) => l.username) : []
  }

  passwordFor(origin: string, username: string): string | undefined {
    return this.all().find((l) => l.origin === origin && l.username === username)?.password
  }

  clear(): void {
    fs.rmSync(this.file, { force: true })
    this.cache = []
  }
}
