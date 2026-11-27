// Who may keep a shell here from far away, and how its output reaches only that device.
import type { AppState } from '../../shared/types.ts'
import { hiddenFromRemote } from './hidden.ts'
import type { TrustStore } from './trust.ts'

export interface TerminalAccess {
  push(deviceId: string, topic: string, payload: unknown): void
  allowed(deviceId: string, projectId: string): boolean
  /** called when what is allowed may have changed */
  onChange(cb: () => void): void
}

export interface TerminalAccessDeps {
  enabled(): boolean
  trust: Pick<TrustStore, 'get' | 'on'>
  state(): AppState
  onState(cb: () => void): void
  push(deviceId: string, topic: string, payload: unknown): void
  home?: string
}

export function terminalAccess(deps: TerminalAccessDeps): TerminalAccess {
  return {
    push: deps.push,
    allowed(deviceId, projectId) {
      if (!deps.enabled() || !deps.trust.get(deviceId, 'client')?.terminal) return false
      const p = deps.state().projects.find(x => x.id === projectId)
      return !!p && !hiddenFromRemote(deps.home)(p)
    },
    onChange(cb) {
      deps.trust.on('change', cb)
      deps.onState(cb)
    }
  }
}
