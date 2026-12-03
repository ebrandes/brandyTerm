import { createPortal } from 'react-dom'
import type { ClaudeAccount } from '../types'
import { accountTip } from '../account-view'

/** where the tooltip opens: beside the row, growing upwards since the block sits at the bottom */
export interface TipAt {
  left: number
  bottom: number
}

export const tipBeside = (el: Element): TipAt => {
  const r = el.getBoundingClientRect()
  return { left: r.right + 18, bottom: Math.max(8, window.innerHeight - r.bottom) }
}

interface Props {
  id: string
  account: ClaudeAccount
  all: ClaudeAccount[]
  active: boolean
  now: number
  at: TipAt
}

/** Everything about one account. In a portal: the sidebar clips and restyles its own content. */
export function AccountTip({ id, account, all, active, now, at }: Props) {
  const { plan, rows, notes, flag } = accountTip(account, all, now)
  return createPortal(
    <div className={`acct-tip${flag ? ' blocked' : ''}`} role="tooltip" id={id} style={at}>
      <div className="acct-tip-head">
        <span>{account.label}</span>
        {plan && <span className="acct-plan">{plan}</span>}
      </div>
      {rows.map((row) => (
        <div key={row} className="acct-tip-row">
          {row}
        </div>
      ))}
      {notes.map((note) => (
        <div key={note} className="acct-tip-note">
          {note}
        </div>
      ))}
      <div className="acct-tip-hint">{active ? 'Conta em uso' : 'Clique para usar'} · duplo clique para renomear</div>
    </div>,
    document.body
  )
}
