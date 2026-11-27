// Page tools: read, click, type, keys, scroll and wait. Input goes through the DevTools protocol, which
// works even when the app window is not the focused one.
import { inPage } from './agent-scripts.ts'
import { describeTab, settle } from './agent-tabs.ts'
import type { AgentBrowser, Args, Live } from './agent-types.ts'
import { loaded, LOAD_TIMEOUT_MS, until, within } from './agent-wait.ts'
import { acquire, send } from './debugger-hub.ts'

const MAX_CHARS = 20_000
/** under the gateway's cap on a result */
const MAX_CHARS_ASKED = 90_000

function limit(v: unknown): number {
  return typeof v === 'number' && v > 0 ? Math.min(Math.floor(v), MAX_CHARS_ASKED) : MAX_CHARS
}

const target = (a: Args): Args => ({
  ref: typeof a.ref === 'number' ? a.ref : undefined,
  selector: typeof a.selector === 'string' && a.selector ? a.selector : undefined,
  text: typeof a.text === 'string' && a.text ? a.text : undefined
})

export async function read(live: Live, args: Args, signal: AbortSignal): Promise<unknown> {
  const input = { selector: target(args).selector, max: limit(args.max_chars) }
  if (args.mode === 'elements') {
    const out = await inPage<{ elements: string; shown: number; total: number }>(live.wc, 'elements', input, signal)
    return { ...describeTab(live.tab), ...out }
  }
  const out = await inPage<{ text: string; total: number }>(live.wc, 'text', input, signal)
  return { ...describeTab(live.tab), ...(out.total > out.text.length ? { truncated: true, total_chars: out.total } : {}), text: out.text }
}

async function cdp(live: Live, signal: AbortSignal, method: string, params: Record<string, unknown>): Promise<void> {
  await acquire(live.wc, 'agent')
  await within(send(live.wc, method, params), 10_000, signal, 'A página não aceitou a entrada a tempo.')
}

export async function click(page: AgentBrowser, live: Live, args: Args, signal: AbortSignal): Promise<unknown> {
  const spot = await inPage<{ x: number; y: number; name: string }>(live.wc, 'point', target(args), signal)
  const at = { x: spot.x, y: spot.y, button: 'left', clickCount: 1 }
  const out = await settle(page, live, signal, async () => {
    await cdp(live, signal, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: spot.x, y: spot.y })
    await cdp(live, signal, 'Input.dispatchMouseEvent', { type: 'mousePressed', ...at })
    await cdp(live, signal, 'Input.dispatchMouseEvent', { type: 'mouseReleased', ...at })
  })
  return { clicked: spot.name, ...out }
}

const KEYS: Record<string, { code: string; keyCode: number; key?: string; text?: string }> = {
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  Tab: { code: 'Tab', keyCode: 9 },
  Escape: { code: 'Escape', keyCode: 27 },
  Backspace: { code: 'Backspace', keyCode: 8 },
  Delete: { code: 'Delete', keyCode: 46 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  PageUp: { code: 'PageUp', keyCode: 33 },
  PageDown: { code: 'PageDown', keyCode: 34 },
  Home: { code: 'Home', keyCode: 36 },
  End: { code: 'End', keyCode: 35 },
  Space: { code: 'Space', keyCode: 32, key: ' ', text: ' ' }
}

async function stroke(live: Live, signal: AbortSignal, name: string): Promise<void> {
  const k = KEYS[name]
  if (!k) throw new Error(`Tecla não suportada. Use: ${Object.keys(KEYS).join(', ')}.`)
  const base = { key: k.key ?? name, code: k.code, windowsVirtualKeyCode: k.keyCode, nativeVirtualKeyCode: k.keyCode }
  await cdp(live, signal, 'Input.dispatchKeyEvent', k.text ? { type: 'keyDown', ...base, text: k.text } : { type: 'rawKeyDown', ...base })
  await cdp(live, signal, 'Input.dispatchKeyEvent', { type: 'keyUp', ...base })
}

export async function pressKey(page: AgentBrowser, live: Live, args: Args, signal: AbortSignal): Promise<unknown> {
  return settle(page, live, signal, () => stroke(live, signal, String(args.key ?? '')))
}

export async function typeText(page: AgentBrowser, live: Live, args: Args, signal: AbortSignal): Promise<unknown> {
  if (typeof args.text !== 'string') throw new Error('Informe o texto.')
  const text = args.text
  const { ref, selector } = target(args)
  await inPage(live.wc, 'focus', { ref, selector, clear: args.clear === true }, signal)
  return settle(page, live, signal, async () => {
    if (text) await cdp(live, signal, 'Input.insertText', { text })
    // an empty text with clear erases the selection
    else if (args.clear === true) await stroke(live, signal, 'Delete')
    if (args.submit === true) await stroke(live, signal, 'Enter')
  })
}

export async function scroll(live: Live, args: Args, signal: AbortSignal): Promise<unknown> {
  const input = { ref: target(args).ref, to: args.to, dy: args.dy }
  const at = await inPage<object>(live.wc, 'scroll', input, signal)
  return { ...describeTab(live.tab), ...at }
}

export async function waitFor(live: Live, args: Args, signal: AbortSignal): Promise<unknown> {
  const ms = typeof args.timeout_ms === 'number' && args.timeout_ms > 0 ? Math.min(args.timeout_ms, 120_000) : LOAD_TIMEOUT_MS
  const end = Date.now() + ms
  const left = (): number => Math.max(0, end - Date.now())
  let ok = await loaded(live.wc, ms, signal)
  const { selector, text } = target(args)
  if (ok && (selector || text)) {
    // a navigation in the middle of the wait makes one check fail: try again
    ok = await until(() => inPage<boolean>(live.wc, 'has', { selector, text }, signal, 5000).catch((e: Error) => {
      if (signal.aborted) throw e
      return false
    }), left(), signal, 250)
  }
  return { ...describeTab(live.tab), found: ok, ...(ok ? {} : { note: 'O tempo acabou.' }) }
}
