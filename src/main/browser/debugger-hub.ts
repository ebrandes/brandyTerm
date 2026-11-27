// The only owner of webContents.debugger. Two parts of the app use it (the device toolbar and the
// threads' tools), and detaching drops every override and domain at once: so it is reference counted.
import type { WebContents } from 'electron'
import type { CdpCommand } from '../../shared/browser-emulation.ts'

export type DebuggerOwner = 'device' | 'agent' | 'mirror'

/** what each owner needs enabled again after a fresh attach */
const held = new WeakMap<WebContents, Map<DebuggerOwner, CdpCommand[]>>()

function owners(wc: WebContents): Map<DebuggerOwner, CdpCommand[]> {
  let map = held.get(wc)
  if (!map) held.set(wc, (map = new Map()))
  return map
}

export function send(wc: WebContents, method: string, params: Record<string, unknown> = {}): Promise<unknown> {
  return wc.debugger.sendCommand(method, params)
}

async function replay(wc: WebContents): Promise<void> {
  for (const setup of owners(wc).values()) for (const [method, params] of setup) await send(wc, method, params)
}

/** attaches if needed and registers the owner. Safe to call again: it also recovers a lost attachment. */
export async function acquire(wc: WebContents, owner: DebuggerOwner, setup: CdpCommand[] = []): Promise<void> {
  const map = owners(wc)
  const had = map.get(owner)
  // a call with no setup keeps what the owner had asked for before
  const missing = setup.length > 0 && !had?.length
  if (!had || setup.length) map.set(owner, setup)
  if (!wc.debugger.isAttached()) {
    wc.debugger.attach('1.3')
    await replay(wc)
  } else if (missing) {
    for (const [method, params] of setup) await send(wc, method, params)
  }
}

/** for an owner that sets no overrides (the mirror): detaches only when nobody is left, so the others lose nothing */
export function leave(wc: WebContents, owner: DebuggerOwner): void {
  const map = owners(wc)
  if (map.delete(owner) && !map.size && wc.debugger.isAttached()) wc.debugger.detach()
}

export async function release(wc: WebContents, owner: DebuggerOwner): Promise<void> {
  const map = owners(wc)
  if (!map.delete(owner) || !wc.debugger.isAttached()) return
  // detaching is what drops the leaving owner's overrides; whoever stays gets its setup back
  wc.debugger.detach()
  if (!map.size) return
  wc.debugger.attach('1.3')
  await replay(wc)
}
