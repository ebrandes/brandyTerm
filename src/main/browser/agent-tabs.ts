// Tab tools: open, list, activate, close, and wait for what a navigation leads to.
import { isWebUrl, toAddress } from '../../shared/browser-devices.ts'
import type { AgentBrowser, AgentTab, Args, Live } from './agent-types.ts'
import { loaded, LOAD_TIMEOUT_MS, pause, within } from './agent-wait.ts'

export const NO_TAB = 'Aba não encontrada. Veja browser_tabs.'
const NO_PAGE = 'Nenhuma página aberta. Use browser_open.'

/** the tab the call is about: the given one, or the active one */
export function pick(page: AgentBrowser, args: Args): Live {
  const id = typeof args.tab === 'number' ? args.tab : page.state().activeId
  const tab = id === null ? null : page.tabById(id)
  const wc = tab?.contents()
  if (!tab || !wc) throw new Error(typeof args.tab === 'number' ? NO_TAB : NO_PAGE)
  return { tab, wc }
}

/** where a tab stands. Every answer carries it, since tabs are shared. */
export function describeTab(tab: AgentTab): { tab: number; url: string; title: string; loading?: true; error?: string } {
  const wc = tab.contents()
  const url = tab.url()
  return {
    tab: tab.id, url, title: url ? wc?.getTitle() ?? '' : '',
    ...(wc?.isLoading() ? { loading: true as const } : {}),
    ...(tab.error ? { error: tab.error } : {})
  }
}

export function listTabs(page: AgentBrowser): unknown {
  const active = page.state().activeId
  return { tabs: page.tabList().map((t) => ({ ...describeTab(t), ...(t.id === active ? { active: true } : {}) })) }
}

/** onTab runs once the tab is in front, before the address loads */
export async function openUrl(page: AgentBrowser, args: Args, signal: AbortSignal, onTab: (live: Live) => Promise<void>): Promise<unknown> {
  const url = toAddress(typeof args.url === 'string' ? args.url : '')
  if (!url || !isWebUrl(url)) throw new Error('Endereço não permitido (só páginas web http/https).')
  let tab: AgentTab | null
  if (typeof args.tab === 'number') tab = pick(page, args).tab
  else {
    const active = page.state().activeId
    tab = args.new_tab === true || active === null ? null : page.tabById(active)
    tab ??= page.openTab()
  }
  const wc = tab?.contents()
  if (!tab || !wc) throw new Error('Navegador indisponível: a janela do app está fechada.')
  page.activateTab(tab.id)
  // a new tab is still loading its blank page
  await loaded(wc, 5000, signal)
  await onTab({ tab, wc })
  tab.error = undefined
  let slow = false
  // a failed load shows up in tab.error (did-fail-load); only the deadline matters here
  await within(wc.loadURL(url).catch(() => {}), LOAD_TIMEOUT_MS, signal, 'slow').catch((e: Error) => {
    if (e.message !== 'slow') throw e
    slow = true
  })
  // loadURL resolves before the page reports it stopped
  if (!slow) await loaded(wc, 5000, signal)
  return { ...describeTab(tab), ...(slow ? { note: 'A página ainda está carregando. Use browser_wait.' } : {}) }
}

/** runs an action that may navigate or open a popup, waits for it to settle and says where things ended up */
export async function settle(page: AgentBrowser, live: Live, signal: AbortSignal, act: () => Promise<void>): Promise<Record<string, unknown>> {
  const before = new Set(page.tabList().map((t) => t.id))
  await act()
  await pause(400, signal)
  const opened = page.tabList().find((t) => !before.has(t.id))
  const target = opened ?? live.tab
  const wc = target.contents()
  if (wc) await loaded(wc, LOAD_TIMEOUT_MS, signal)
  return { ...describeTab(target), ...(opened ? { opened_new_tab: true } : {}) }
}

export function activate(page: AgentBrowser, args: Args): unknown {
  const { tab } = pick(page, args)
  page.activateTab(tab.id)
  return describeTab(tab)
}

export function closeTab(page: AgentBrowser, args: Args): unknown {
  // never the user's tab by default
  if (typeof args.tab !== 'number') throw new Error('Informe a aba a fechar (tab).')
  const { tab } = pick(page, args)
  page.closeTab(tab.id)
  return listTabs(page)
}
