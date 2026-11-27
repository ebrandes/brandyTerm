// Imports the user's Chrome logins, only when asked. macOS only: see WINDOWS_REASON.
import fs from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { BrowserImportInfo, BrowserImportRequest, BrowserImportResult } from '../../shared/browser-types.ts'
import { deriveMacKey } from './chrome-crypto.ts'
import { keychainSecret, listProfiles, withCopy } from './chrome-files.ts'
import { COOKIE_SQL, LOGIN_SQL, toCookie, toLogin, type CookieInput, type CookieRow, type LoginRow } from './chrome-rows.ts'
import type { PasswordStore, SavedLogin } from './password-store.ts'

export const WINDOWS_REASON =
  'No Windows a importação está bloqueada: desde o Chrome 127 os cookies (e, hoje, as senhas) usam criptografia vinculada ao ' +
  'próprio Chrome (app-bound encryption). Abrir isso exigiria admin, injeção no processo ou burlar a proteção, e o BrandyTerm não faz isso. ' +
  'O que você logar aqui dentro continua salvo neste navegador.'

export const chromeRoot = (): string => join(homedir(), 'Library', 'Application Support', 'Google', 'Chrome')

export interface ImportDeps {
  passwords: PasswordStore
  setCookie: (c: CookieInput) => Promise<void>
  flush: () => Promise<void>
  /** replaced by tests */
  platform?: string
  root?: string
  secret?: () => Promise<string>
}

export function importInfo(deps: Pick<ImportDeps, 'passwords' | 'platform' | 'root'>): BrowserImportInfo {
  const platform = deps.platform ?? process.platform
  const none = { supported: false, profiles: [], savedPasswords: deps.passwords.count() }
  if (platform === 'win32') return { ...none, reason: WINDOWS_REASON }
  if (platform !== 'darwin') return { ...none, reason: 'A importação do Chrome só existe no macOS.' }
  const profiles = listProfiles(deps.root ?? chromeRoot())
  return profiles.length
    ? { supported: true, profiles, savedPasswords: none.savedPasswords }
    : { ...none, reason: 'Nenhum perfil do Google Chrome encontrado neste Mac.' }
}

async function importCookies(dir: string, key: Buffer, deps: ImportDeps): Promise<{ done: number; skipped: number }> {
  const file = [join(dir, 'Network', 'Cookies'), join(dir, 'Cookies')].find((f) => fs.existsSync(f))
  if (!file) return { done: 0, skipped: 0 }
  const { rows, version } = await withCopy(file, async (q) => ({
    version: Number((await q<{ value: string }>("SELECT value FROM meta WHERE key = 'version'"))[0]?.value ?? 0),
    rows: await q<CookieRow>(COOKIE_SQL)
  }))
  const now = Date.now() / 1000
  let done = 0
  for (const row of rows) {
    const cookie = toCookie(row, key, version, now)
    if (!cookie) continue
    // Chromium refuses some old cookies; one refusal does not stop the others
    try {
      await deps.setCookie(cookie)
      done++
    } catch { /* counted as skipped; its error quotes the cookie */ }
  }
  await deps.flush()
  return { done, skipped: rows.length - done }
}

async function importPasswords(dir: string, key: Buffer, deps: ImportDeps): Promise<{ done: number; skipped: number }> {
  const found: SavedLogin[] = []
  let total = 0
  // the second file holds the passwords of the Google account
  for (const name of ['Login Data', 'Login Data For Account']) {
    const file = join(dir, name)
    if (!fs.existsSync(file)) continue
    const rows = await withCopy(file, (q) => q<LoginRow>(LOGIN_SQL))
    total += rows.length
    for (const row of rows) {
      const login = toLogin(row, key)
      if (login) found.push(login)
    }
  }
  if (found.length) deps.passwords.merge(found)
  return { done: found.length, skipped: total - found.length }
}

export async function importFromChrome(req: BrowserImportRequest, deps: ImportDeps): Promise<BrowserImportResult> {
  const info = importInfo(deps)
  if (!info.supported) return { ok: false, error: info.reason ?? 'Importação indisponível.' }
  // only a listed profile: the id becomes a path
  if (!info.profiles.some((p) => p.id === req.profileId)) return { ok: false, error: 'Perfil do Chrome desconhecido.' }
  if (!req.cookies && !req.passwords) return { ok: false, error: 'Escolha o que importar.' }
  const dir = join(deps.root ?? chromeRoot(), req.profileId)
  try {
    const key = deriveMacKey(await (deps.secret ?? keychainSecret)())
    const none = { done: 0, skipped: 0 }
    const cookies = req.cookies ? await importCookies(dir, key, deps) : none
    const passwords = req.passwords ? await importPasswords(dir, key, deps) : none
    return { ok: true, cookies: cookies.done, cookiesSkipped: cookies.skipped, passwords: passwords.done, passwordsSkipped: passwords.skipped }
  } catch (e) {
    // every error thrown on this path has a fixed message or is a file system error (paths only)
    return { ok: false, error: e instanceof Error ? e.message : 'A importação falhou.' }
  }
}
