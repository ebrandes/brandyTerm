import type { ReactNode } from 'react'

interface Props {
  title: string
  count: number
  /** said on the right of the title while the list is empty */
  empty?: string
  tip?: string
  error?: string
  children?: ReactNode
}

/** A list of "Acesso remoto": title with its count, or a short word when there is nothing, then one line per item. */
export function RemoteList({ title, count, empty = 'nenhum', tip, error, children }: Props) {
  return (
    <div className="rp-list">
      <div className="rp-list-head" title={tip}>
        <h4>{title}</h4>
        {count > 0 ? <span className="rp-badge">{count}</span> : !error && <span className="rp-empty">{empty}</span>}
      </div>
      {error && <p className="rp-error" role="alert">{error}</p>}
      {children}
    </div>
  )
}
