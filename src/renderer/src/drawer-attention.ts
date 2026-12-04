// Which drawer sections need a look. Each condition is the very one its panel uses, so rail and panel never disagree. No DOM/Electron.
import type { AppState } from '../../shared/types.ts'
import type { ConnectorsState } from '../../shared/connectors.ts'
import type { AccountsState } from '../../shared/account-types.ts'
import type { RemoteStatus } from '../../shared/remote/status.ts'
import type { SectionId } from '../../shared/drawer-sections.ts'
import { accountFlag } from './account-view.ts'

/** A connector login is waiting: "Conectores" opens by itself. */
export const hasPendingLogin = (c?: Pick<ConnectorsState, 'logins'>): boolean => (c?.logins.length ?? 0) > 0

/** Remote access was asked for and the server could not start. */
export const remoteFailed = (enabled: boolean, status: RemoteStatus): boolean => enabled && status.state === 'failed'

/** Some Claude account carries the "erro" or "limite" flag (as its row does). */
export const accountsBlocked = (a: Pick<AccountsState, 'list'> | undefined, nowMs: number): boolean =>
  (a?.list ?? []).some((x) => accountFlag(x, nowMs) !== undefined)

/**
 * Sections to flag, in drawer order. The server's live status is not part of AppState (the panel asks for it
 * on its own), so the caller passes it. "Agentes" has no warning today (its header only counts the ready ones), so it never flags.
 */
export function attention(s: AppState, remote?: RemoteStatus, nowMs: number = Date.now()): SectionId[] {
  const out: SectionId[] = []
  if (hasPendingLogin(s.connectors)) out.push('conectores')
  if (remote && remoteFailed(s.settings?.remote?.enabled ?? false, remote)) out.push('remoto')
  if (accountsBlocked(s.accounts, nowMs)) out.push('conta')
  return out
}
