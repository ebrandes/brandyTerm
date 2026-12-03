import { app } from 'electron'
import { join } from 'node:path'
import type { Engine } from '../engine.ts'
import { registry } from '../rpc/registry.ts'
import { appSettings } from '../settings.ts'
import { DEFAULT_REMOTE } from './remote-settings.ts'
import { publishMdns } from './mdns.ts'
import { HostServer } from './server.ts'
import type { MutualPeer } from './mutual-peer.ts'
import { phoneWebRoot } from './mobile-static.ts'
import { TrustStore } from './trust.ts'
import { loadIdentity } from './identity.ts'
import { readGuard } from './read-guard.ts'
import { attachmentsRoot } from '../attachments.ts'
import type { RemoteStatus } from '../../shared/remote/status.ts'
import { hostRunner } from './runner.ts'

export interface Remote {
  trust: TrustStore
  server(): HostServer | null
  /** running, off, or the port that could not be opened */
  status(): RemoteStatus
  /** called when a device's last connection ends (also when it is revoked) */
  onGone(cb: (deviceId: string) => void): void
  /** called when a computer pairs with this machine's code both ways: it is to be dialed back */
  onPaired(cb: (peer: MutualPeer) => void): void
  /** called when a trusted device authenticates, with the IP it connected from */
  onCalled(cb: (pub: string, ip: string) => void): void
  stop(): Promise<void>
}

/** Runs the LAN host server while `settings.remote.enabled`, restarting it when the port changes. */
export function startRemote(engine: Engine): Remote {
  const trust = new TrustStore(app.getPath('userData'))
  const guard = readGuard({ userData: () => app.getPath('userData'), attachmentsRoot })
  const gone: ((deviceId: string) => void)[] = []
  const paired: ((peer: MutualPeer) => void)[] = []
  const called: ((pub: string, ip: string) => void)[] = []
  const runner = hostRunner({
    desired: () => {
      const r = { ...DEFAULT_REMOTE, ...appSettings().remote }
      return r.enabled ? r.port : null
    },
    make: () => new HostServer({
      state: () => engine.state,
      invoke: (channel, arg, ctx) => registry.invoke(channel, arg, ctx),
      onChange: cb => {
        engine.on('change', cb)
        return () => engine.off('change', cb)
      },
      trust,
      machine: () => engine.state.machine ?? loadIdentity(),
      publish: publishMdns,
      guard,
      webRoot: () => phoneWebRoot(__dirname, !!process.env.ELECTRON_RENDERER_URL),
      onGone: id => { for (const cb of gone) cb(id) },
      onClient: (pub, ip) => { for (const cb of called) cb(pub, ip) },
      onMutual: peer => { for (const cb of paired) cb(peer) }
    })
  })
  const sync = (): void => void runner.sync()
  engine.on('change', sync)
  sync()

  return {
    trust,
    server: runner.server,
    status: runner.status,
    onGone: cb => { gone.push(cb) },
    onPaired: cb => { paired.push(cb) },
    onCalled: cb => { called.push(cb) },
    async stop() {
      engine.off('change', sync)
      await runner.stop()
    }
  }
}
