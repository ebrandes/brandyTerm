// The connector catalog: shipped presets not installed yet. Pure, so the panel can move without it.
import type { ConnectorView, Preset } from '../../../shared/connectors.ts'
import { entrarArgs } from './status.ts'

/** Presets no installed connector came from, in catalog order. */
export function notInstalled(presets: Preset[], list: Pick<ConnectorView, 'preset'>[]): Preset[] {
  const have = new Set(list.map((c) => c.preset).filter(Boolean))
  return presets.filter((p) => !have.has(p.id))
}

/** How "Conectar" reaches the account: what the catalog row says under the name. */
export function authLabel(p: Pick<Preset, 'auth'>): string {
  switch (p.auth.kind) {
    case 'oauth': return 'Login no navegador'
    case 'token': return 'Pede um token'
    case 'cli': return `Login pelo ${p.auth.command[0]} CLI`
    default: return 'Sem login'
  }
}

/** The login to start right after installing: none for a connector without auth, else the row's Entrar. */
export function loginAfterAdd(id: string, p: Pick<Preset, 'auth'>): { id: string; values?: Record<string, string> } | undefined {
  return p.auth.kind === 'none' ? undefined : entrarArgs({ id, authKind: p.auth.kind })
}
