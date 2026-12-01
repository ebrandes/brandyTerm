/** Claude subscriptions and their usage limits; re-exported by types.ts. */

export interface LimitWindow {
  /** 0..1 of the window already used */
  utilization: number
  /** epoch seconds */
  resetsAt?: number
}

/** A Claude subscription BrandyTerm can bill: the CLI's own login or a `claude setup-token` token. */
export interface ClaudeAccount {
  id: string
  label: string
  kind: 'login' | 'token'
  /** plan reported by `claude auth status` (login account only) */
  plan?: string
  fiveHour?: LimitWindow
  sevenDay?: LimitWindow
  /** the subscription refused requests until this epoch second */
  limitedUntil?: number
  checkedAt?: string
  checking?: boolean
  error?: string
}

export interface AccountsState {
  list: ClaudeAccount[]
  activeId: string
  /** switch to another account when the active one reaches its limit */
  autoSwitch: boolean
  /** last automatic switch, shown in the sidebar */
  lastSwitch?: string
  /** `claude setup-token` running for a new account */
  login?: { label: string; error?: string; url?: string }
}
