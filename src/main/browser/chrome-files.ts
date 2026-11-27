// Reading Chrome's files on macOS: the profile list, and its SQLite databases from a private copy.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface ChromeProfile {
  id: string
  name: string
}

export function listProfiles(root: string): ChromeProfile[] {
  let cache: Record<string, { name?: string }> = {}
  try {
    cache = JSON.parse(fs.readFileSync(join(root, 'Local State'), 'utf8'))?.profile?.info_cache ?? {}
  } catch {
    return []
  }
  return Object.entries(cache)
    .filter(([id]) => /^[\w .-]+$/.test(id) && id !== '..' && fs.existsSync(join(root, id)))
    .map(([id, info]) => ({ id, name: info.name || id }))
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
}

/** the system's own sqlite3: nothing to install or build */
function query<T>(db: string, sql: string): Promise<T[]> {
  return new Promise((done, fail) => {
    execFile('/usr/bin/sqlite3', ['-batch', '-init', '/dev/null', '-json', db, sql], { maxBuffer: 256 * 1024 * 1024, timeout: 60_000 },
      (e, out) => {
        // a fixed message: the output holds the user's data
        if (e) return fail(new Error('Não foi possível ler o banco de dados do Chrome.'))
        try {
          done(out.trim() ? (JSON.parse(out) as T[]) : [])
        } catch {
          fail(new Error('O banco de dados do Chrome respondeu algo ilegível.'))
        }
      })
  })
}

/** Chrome keeps its databases locked while open: reads a copy, removed right after */
export async function withCopy<T>(file: string, read: (q: <R>(sql: string) => Promise<R[]>) => Promise<T>): Promise<T> {
  const dir = fs.mkdtempSync(join(tmpdir(), 'brandy-chrome-'))
  try {
    const copy = join(dir, 'db')
    fs.copyFileSync(file, copy)
    for (const suffix of ['-wal', '-journal']) {
      if (fs.existsSync(file + suffix)) fs.copyFileSync(file + suffix, copy + suffix)
    }
    return await read((sql) => query(copy, sql))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/** the Keychain asks the user before answering */
export function keychainSecret(): Promise<string> {
  return new Promise((done, fail) => {
    execFile('/usr/bin/security', ['find-generic-password', '-w', '-s', 'Chrome Safe Storage', '-a', 'Chrome'], { timeout: 120_000 },
      (e, out) => {
        const secret = String(out).replace(/\r?\n$/, '')
        // never the error object: it carries the command's output
        if (e || !secret) return fail(new Error('O Keychain não liberou a chave "Chrome Safe Storage" (acesso negado ou item ausente).'))
        done(secret)
      })
  })
}
