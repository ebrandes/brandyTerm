// Fills the page's login form, only when the user asks, and only for the password's exact origin.
import type { WebContents } from 'electron'
import { originOf, type PasswordStore } from './password-store.ts'

/** an isolated world: the page's scripts cannot have replaced what the filling code calls */
const WORLD = 1001

export function fillScript(origin: string, username: string, password: string): string {
  const arg = JSON.stringify({ origin, username, password })
  return `(({ origin, username, password }) => {
    if (location.origin !== origin) return false
    const visible = (e) => !e.disabled && !e.readOnly && e.getClientRects().length > 0
    const inputs = Array.from(document.querySelectorAll('input')).filter(visible)
    const secret = inputs.find((e) => e.type === 'password')
    const scope = secret ? inputs.slice(0, inputs.indexOf(secret)).filter((e) => !secret.form || e.form === secret.form) : inputs
    const named = scope.filter((e) => ['text', 'email', 'tel'].includes(e.type))
    const hinted = named.filter((e) => /user|email|login|identifier/i.test(e.name + ' ' + e.id + ' ' + e.autocomplete + ' ' + e.type))
    // two-step forms show only the user name first: without a password field, fill only a clear one
    const user = secret ? named[named.length - 1] : hinted[0]
    const set = (e, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v)
      e.dispatchEvent(new Event('input', { bubbles: true }))
      e.dispatchEvent(new Event('change', { bubbles: true }))
    }
    if (user && username) set(user, username)
    if (secret) set(secret, password)
    return !!(secret || (user && username))
  })(${arg})`
}

export async function fillLogin(wc: WebContents, store: PasswordStore, username: string): Promise<boolean> {
  const origin = originOf(wc.getURL())
  const password = origin ? store.passwordFor(origin, username) : undefined
  if (!origin || password === undefined) return false
  try {
    return (await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: fillScript(origin, username, password) }])) === true
  } catch {
    // never the error: it could quote the script, and with it the password
    return false
  }
}
