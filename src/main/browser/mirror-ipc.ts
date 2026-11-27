// The browser:mirror-* channels: reached only by paired devices with the browser permission, never by the window.
import { registry, type CallCtx } from '../rpc/registry.ts'
import { ruleOf, type Channel } from '../rpc/channels.ts'
import { MIRROR_TOPIC } from '../../shared/remote/mirror.ts'
import type { Remote } from '../remote/index.ts'
import { Mirror, type MirrorPage } from './mirror.ts'

export function registerMirrorIpc(page: MirrorPage, remote: Remote): Mirror {
  const mirror = new Mirror({
    page,
    push: (id, msg) => remote.server()?.pushTo(id, MIRROR_TOPIC, msg) ?? false,
    allowed: id => remote.trust.get(id, 'client')?.browser === true
  })
  const add = (ch: Channel, fn: (deviceId: string, arg: unknown) => unknown): void =>
    registry.add(ch, (arg: unknown, ctx: CallCtx) => {
      if (!ctx.remote) throw new Error('Só para dispositivos pareados')
      return fn(ctx.remote.deviceId, arg)
    }, ruleOf(ch))
  const field = (arg: unknown, key: string): unknown =>
    typeof arg === 'object' && arg !== null ? (arg as Record<string, unknown>)[key] : undefined
  add('browser:mirror-tabs', id => mirror.tabs(id))
  add('browser:mirror-start', (id, arg) => {
    const tabId = field(arg, 'tabId')
    return mirror.start(id, typeof tabId === 'number' ? tabId : undefined)
  })
  add('browser:mirror-stop', id => mirror.stop(id))
  add('browser:mirror-input', (id, arg) => mirror.input(id, arg))
  add('browser:mirror-activate', (id, arg) => mirror.activate(id, Number(field(arg, 'tabId'))))
  add('browser:mirror-nav', (id, arg) => mirror.nav(id, String(field(arg, 'action'))))
  add('browser:mirror-navigate', (id, arg) => mirror.navigate(id, String(field(arg, 'url'))))
  remote.trust.on('change', () => mirror.prune())
  remote.onGone(id => mirror.stop(id))
  return mirror
}
