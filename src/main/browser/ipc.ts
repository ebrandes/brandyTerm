// The internal browser's IPC: this machine's window only (every channel is denied to remotes).
import { join } from 'node:path'
import { app, session, type BrowserWindow } from 'electron'
import type { BrowserDeviceChoice, BrowserImportRequest, BrowserNavAction, BrowserRect } from '../../shared/browser-types.ts'
import { registry, type Handler } from '../rpc/registry.ts'
import { ruleOf, type Channel } from '../rpc/channels.ts'
import { safeCipher } from '../connectors/safe-cipher.ts'
import { BrowserPage } from './view.ts'
import { PARTITION } from './guards.ts'
import { PasswordStore } from './password-store.ts'
import { fillLogin } from './autofill.ts'
import { importFromChrome, importInfo } from './import-chrome.ts'

const NAV: BrowserNavAction[] = ['back', 'forward', 'reload', 'stop']

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const rectOf = (v: unknown): BrowserRect => {
  const r = (v ?? {}) as Partial<BrowserRect>
  return { x: num(r.x), y: num(r.y), width: num(r.width), height: num(r.height) }
}
const deviceOf = (v: unknown): BrowserDeviceChoice | null => {
  if (!v || typeof v !== 'object') return null
  const d = v as Partial<BrowserDeviceChoice>
  return { id: String(d.id), width: num(d.width), height: num(d.height), mobile: d.mobile !== false }
}

export function registerBrowserIpc(deps: { getWin: () => BrowserWindow | null }): BrowserPage {
  const passwords = new PasswordStore(join(app.getPath('userData'), 'browser-passwords.json'), safeCipher)
  const page = new BrowserPage(deps.getWin, (url) => passwords.usernames(url))
  const add = (channel: Channel, fn: Handler) => registry.add(channel, fn, ruleOf(channel))

  add('browser:get', () => page.state())
  add('browser:show', (rect: unknown) => page.show(rectOf(rect)))
  add('browser:bounds', (rect: unknown) => page.setBounds(rectOf(rect)))
  add('browser:hide', () => page.hide())
  add('browser:open', () => page.open())
  add('browser:close', () => page.close())
  add('browser:tab-new', () => page.newTab())
  add('browser:tab-activate', (id: unknown) => page.activateTab(num(id)))
  add('browser:tab-close', (id: unknown) => page.closeTab(num(id)))
  add('browser:panel', (open: unknown) => page.setPanelOpen(open === true))
  add('browser:navigate', (input: unknown) => page.navigate(String(input)))
  add('browser:nav', (action: unknown) => {
    if (NAV.includes(action as BrowserNavAction)) page.nav(action as BrowserNavAction)
  })
  add('browser:device', (device: unknown) => page.setDevice(deviceOf(device)))
  add('browser:import-info', () => importInfo({ passwords }))
  add('browser:import', async (req: BrowserImportRequest) => {
    const jar = session.fromPartition(PARTITION).cookies
    const result = await importFromChrome(
      { profileId: String(req?.profileId), cookies: req?.cookies === true, passwords: req?.passwords === true },
      { passwords, setCookie: (c) => jar.set(c), flush: () => jar.flushStore() }
    )
    page.emit()
    return result
  })
  add('browser:fill', async (username: unknown) => {
    const wc = page.contents()
    return wc ? fillLogin(wc, passwords, String(username)) : false
  })
  add('browser:clear', async () => {
    const s = session.fromPartition(PARTITION)
    await s.clearStorageData()
    await s.clearCache()
    await s.clearAuthCache()
    passwords.clear()
    page.nav('reload')
    page.emit()
  })

  app.once('before-quit', () => page.release())
  return page
}
