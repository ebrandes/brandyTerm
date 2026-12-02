// Registers the viewer's host side: what paired computers may ask, and the granted folders this machine's user manages.
import type { CallCtx, Handler } from '../rpc/registry.ts'
import { registry } from '../rpc/registry.ts'
import { ruleOf, type Channel } from '../rpc/channels.ts'
import type { Project } from '../../shared/types.ts'
import { isViewRoot, type ViewGrantInfo, type ViewRoot } from '../../shared/remote/view.ts'
import type { TrustStore } from './trust.ts'
import { viewAccess, type ViewAccess } from './view-access.ts'
import { ViewGrants } from './view-grants.ts'

export interface ViewIpcDeps {
  projects: () => Project[]
  trust: TrustStore
  /** app.getPath('userData') */
  userData: () => string
  /** the addresses handed to the window, served by the brandy-remote protocol */
  sessions: { open: (target: { machineId: string; root: ViewRoot }) => string }
  /** ids of the machines this one is paired with */
  machines: () => string[]
}

/** the paired device asking; these calls make no sense from this machine's own window */
const deviceOf = (ctx: CallCtx): string => {
  if (!ctx.remote) throw new Error('Chamada só para outra máquina pareada')
  return ctx.remote.deviceId
}

export function viewHandlers(access: ViewAccess, grants: ViewGrants, trust: TrustStore): Partial<Record<Channel, Handler>> {
  return {
    'view:resolve': (a, ctx) => access.resolveMany(deviceOf(ctx), a),
    'view:locate': (a, ctx) => access.locate(deviceOf(ctx), a),
    'view:grant': (a, ctx) => access.grant(deviceOf(ctx), a),
    'view:stat': (a, ctx) => access.stat(deviceOf(ctx), a),
    'view:read': (a, ctx) => access.read(deviceOf(ctx), a),
    'view:grants': (): ViewGrantInfo[] => grants.list().map(g => ({
      id: g.id, dir: g.dir, deviceId: g.deviceId, at: g.at, deviceName: trust.get(g.deviceId, 'client')?.name ?? 'dispositivo desconhecido'
    })),
    'view:revoke': (id) => grants.revoke(String(id))
  }
}

/** A device that is unpaired loses its grants, so pairing it again starts from nothing. */
export function pruneOnUnpair(grants: ViewGrants, trust: TrustStore): void {
  const prune = (): void => {
    try {
      grants.keepDevices(new Set(trust.list('client').map(d => d.pub)))
    } catch (e) {
      console.error('[remote] pastas liberadas não atualizadas:', e instanceof Error ? e.message : e)
    }
  }
  trust.on('change', prune)
  prune()
}

/** the window asks for the address of a folder of a paired machine; only this machine's own window may */
export function viewOpener(sessions: ViewIpcDeps['sessions'], machines: ViewIpcDeps['machines']) {
  return (a: unknown): string => {
    const { machineId, root } = (a ?? {}) as { machineId?: unknown; root?: unknown }
    if (typeof machineId !== 'string' || !machines().includes(machineId)) throw new Error('Máquina desconhecida')
    if (!isViewRoot(root)) throw new Error('Pasta inválida')
    // rebuilt field by field: the same folder must always give the same origin
    const clean: ViewRoot = 'projectId' in root ? { projectId: root.projectId } : { grantId: root.grantId }
    return sessions.open({ machineId, root: clean })
  }
}

export function registerViewIpc(deps: ViewIpcDeps): void {
  registry.add('remote:view-open', viewOpener(deps.sessions, deps.machines), ruleOf('remote:view-open'))
  const grants = new ViewGrants(deps.userData())
  pruneOnUnpair(grants, deps.trust)
  const handlers = viewHandlers(viewAccess({ projects: deps.projects, grants, userData: deps.userData }), grants, deps.trust)
  for (const [channel, fn] of Object.entries(handlers)) registry.add(channel, fn as Handler, ruleOf(channel as Channel))
}
