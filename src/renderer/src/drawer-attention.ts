// Which drawer sections need a look. Each condition is the very one its panel uses, so rail and panel never disagree. No DOM/Electron.
import type { AgentInfo, AppState } from '../../shared/types.ts'
import type { ConnectorsState } from '../../shared/connectors.ts'
import type { AccountsState } from '../../shared/account-types.ts'
import type { RemoteStatus } from '../../shared/remote/status.ts'
import type { SectionId } from '../../shared/drawer-sections.ts'
import { accountFlag } from './account-view.ts'

/** The CLI is on the PATH but the app cannot run it yet, or it is installed without a login. Simply not installed is no warning. */
export const agentNeedsAction = (a: Pick<AgentInfo, 'installed' | 'found' | 'loggedIn'>): boolean =>
  (a.found === true && !a.installed) || (a.installed && a.loggedIn === false)

/** A connector login is waiting: "Conectores" opens by itself. */
export const hasPendingLogin = (c?: Pick<ConnectorsState, 'logins'>): boolean => (c?.logins.length ?? 0) > 0

/** Remote access was asked for and the server could not start. */
export const remoteFailed = (enabled: boolean, status: RemoteStatus): boolean => enabled && status.state === 'failed'

/** Some Claude account carries the "erro" or "limite" flag (as its row does). */
export const accountsBlocked = (a: Pick<AccountsState, 'list'> | undefined, nowMs: number): boolean =>
  (a?.list ?? []).some((x) => accountFlag(x, nowMs) !== undefined)

/**
 * Sections to flag, in drawer order. The server's live status is not part of AppState (App asks for it once,
 * in useShell), so the caller passes it. "Agentes" flags by `agentNeedsAction` (a new rule: the panel itself shows no warning in its header).
 */
export function attention(s: AppState, remote?: RemoteStatus, nowMs: number = Date.now()): SectionId[] {
  const out: SectionId[] = []
  if (s.agents.some(agentNeedsAction)) out.push('agentes')
  if (hasPendingLogin(s.connectors)) out.push('conectores')
  if (remote && remoteFailed(s.settings?.remote?.enabled ?? false, remote)) out.push('remoto')
  if (accountsBlocked(s.accounts, nowMs)) out.push('conta')
  return out
}
