// The threads' door to the internal browser (op 'browser' of the gateway): the same tabs the user sees.
// Only what is in the switch below exists: importing logins, filling passwords, cookies and clearing data
// are not reachable from here.
import type { Project, Thread } from '../../shared/types.ts'
import { browserLabel, isBrowserTool } from '../connectors/browser-tools.ts'
import type { ThreadRef } from '../../shared/connectors.ts'
import { CALL_CANCELLED } from '../connectors/gateway-protocol.ts'
import type { GwHandler } from '../connectors/gateway-server.ts'
import { applyThreadEvent } from '../thread-events.ts'
import { readConsole, readNetwork, watchPage } from './agent-debug.ts'
import { click, pressKey, read, scroll, typeText, waitFor } from './agent-page.ts'
import { screenshot } from './agent-shot.ts'
import { activate, closeTab, listTabs, openUrl, pick } from './agent-tabs.ts'
import type { AgentBrowser, Args, Live, ShotDeps } from './agent-types.ts'

export interface BrowserGatewayDeps {
  browser: AgentBrowser
  findThread: (ref: ThreadRef) => { p: Project; t: Thread } | undefined
  /** the interface has to redraw the thread */
  touch: () => void
  /** asks the window to maximize the browser, so the user watches */
  reveal: () => void
  shots: ShotDeps
}

export function browserGateway(deps: BrowserGatewayDeps): GwHandler {
  let calls = 0

  async function run(name: string, args: Args, signal: AbortSignal): Promise<unknown> {
    const page = deps.browser
    if (name === 'browser_tabs') return listTabs(page)
    if (name === 'browser_open') {
      return openUrl(page, args, signal, async (live) => {
        deps.reveal()
        await watch(live)
      })
    }
    if (name === 'browser_activate') return activate(page, args)
    if (name === 'browser_close_tab') return closeTab(page, args)
    const live = pick(page, args)
    await watch(live)
    switch (name) {
      case 'browser_read': return read(live, args, signal)
      case 'browser_click': return click(page, live, args, signal)
      case 'browser_type': return typeText(page, live, args, signal)
      case 'browser_key': return pressKey(page, live, args, signal)
      case 'browser_scroll': return scroll(live, args, signal)
      case 'browser_wait': return waitFor(live, args, signal)
      case 'browser_screenshot': return screenshot(live, args, deps.shots, signal)
      case 'browser_console': return readConsole(live, args)
      case 'browser_network': return readNetwork(live, args)
      default: throw new Error('Ferramenta de navegador desconhecida.')
    }
  }

  // console and requests are a bonus: a tab that refuses the debugger still takes the other tools
  const watch = (live: Live): Promise<void> => watchPage(live.wc).catch(() => {})

  return async (ref, req, signal) => {
    const found = deps.findThread(ref)
    if (!found) throw new Error('Thread encerrada.')
    const name = req.tool ?? ''
    if (!isBrowserTool(name)) throw new Error('Ferramenta de navegador desconhecida.')
    if (signal.aborted) throw new Error(CALL_CANCELLED)
    const args = (req.args && typeof req.args === 'object' ? req.args : {}) as Args
    const id = `browser-${++calls}`
    const note = (e: Parameters<typeof applyThreadEvent>[2]): void => {
      applyThreadEvent(found.p, found.t, e)
      deps.touch()
    }
    note({ kind: 'activity', text: browserLabel(name, args), id })
    try {
      return await run(name, args, signal)
    } finally {
      note({ kind: 'tool-end', id })
    }
  }
}
