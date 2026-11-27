// A browser made of plain objects, for the tests of the threads' tools.
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import type { NativeImage } from 'electron'
import type { BrowserState } from '../../shared/browser-types.ts'
import type { Project, Thread } from '../../shared/types.ts'
import { browserGateway } from './agent.ts'
import type { AgentBrowser, AgentTab } from './agent-types.ts'

export const image = (width = 800, height = 600): NativeImage =>
  ({
    isEmpty: () => false,
    getSize: () => ({ width, height }),
    resize: (o: { width: number }) => image(o.width, Math.round((height * o.width) / width)),
    toJPEG: () => Buffer.from('jpeg-bytes')
  }) as unknown as NativeImage

export function fakeBrowser() {
  const tabs: (AgentTab & { address: string })[] = []
  let activeId: number | null = null
  let ids = 0
  /** what ran in the page, and every protocol command */
  const log: string[] = []
  /** the answers of the page scripts, by a piece of text only that script has */
  const page: Record<string, unknown> = {}
  const emitters: EventEmitter[] = []
  /** how long a page keeps loading after loadURL resolves, as real pages do */
  const net = { settleMs: 0, busyUntil: 0 }

  const openTab = (): AgentTab => {
    const events = new EventEmitter()
    emitters.push(events)
    let attached = false
    const tab = {
      id: ++ids,
      address: '',
      url: () => tab.address,
      contents: () => wc as never
    }
    const wc = {
      isDestroyed: () => false,
      isLoading: () => Date.now() < net.busyUntil,
      getTitle: () => 'Example Domain',
      loadURL: async (u: string) => {
        log.push('load ' + u)
        tab.address = u
        net.busyUntil = Date.now() + net.settleMs
      },
      capturePage: async () => image(),
      executeJavaScriptInIsolatedWorld: async (_w: number, [{ code }]: { code: string }[]) => {
        log.push('script')
        const key = Object.keys(page).find((k) => code.includes(k))
        return key ? page[key] : { error: 'script sem resposta' }
      },
      debugger: {
        on: events.on.bind(events),
        isAttached: () => attached,
        attach: () => { attached = true },
        detach: () => { attached = false },
        sendCommand: async (method: string) => { log.push(method); return {} }
      }
    }
    tabs.push(tab)
    activeId = tab.id
    return tab
  }

  const browser: AgentBrowser = {
    state: () => ({ activeId }) as BrowserState,
    openTab,
    tabList: () => tabs,
    tabById: (id) => tabs.find((t) => t.id === id) ?? null,
    activateTab: (id) => { activeId = id },
    closeTab: (id) => {
      tabs.splice(tabs.findIndex((t) => t.id === id), 1)
      activeId = tabs[0]?.id ?? null
    }
  }
  return { browser, log, page, emitters, net }
}

export function fakeGateway() {
  const fake = fakeBrowser()
  const dir = fs.mkdtempSync(join(os.tmpdir(), 'bshots-'))
  const thread = { id: 't', steps: [], todos: [] } as unknown as Thread
  const project = { id: 'p', path: '/p' } as unknown as Project
  /** the thread's steps each time the interface was told to redraw */
  const redraws: string[][] = []
  let reveals = 0
  const handle = browserGateway({
    browser: fake.browser,
    findThread: (ref) => (ref.threadId === 't' ? { p: project, t: thread } : undefined),
    touch: () => redraws.push([...thread.steps]),
    reveal: () => { reveals++ },
    shots: { dir: join(dir, 'shots'), imageFrom: () => image() }
  })
  const call = (tool: string, args: object = {}, signal = new AbortController().signal, threadId = 't'): Promise<unknown> =>
    handle({ projectId: 'p', threadId }, { id: 1, token: 'checked-by-the-server', op: 'browser', tool, args: args as Record<string, unknown> }, signal)
  return { ...fake, call, thread, redraws, reveals: () => reveals }
}
