// The part of a screen that scrolls, between the header and whatever stays at the bottom. A conversation
// follows what arrives and offers a way back to the end.
import type { ReactNode } from 'react'
import { useFollow } from './use-follow.ts'

export function Scroller({ follow = false, waiting, children }: {
  follow?: boolean
  /** something at the end asks for the user: the way back says so, in amber */
  waiting?: boolean
  children: ReactNode
}) {
  const { ref, onScroll, away, toEnd } = useFollow<HTMLDivElement>(follow)
  return (
    <div className="m-scroll">
      <div className="m-body" ref={ref} onScroll={onScroll}>{children}</div>
      {follow && away && (
        <button type="button" className={`m-jump${waiting ? ' waiting' : ''}`} onClick={toEnd}>
          {waiting ? 'Aguardando você' : 'Ir para o fim'} ↓
        </button>
      )}
    </div>
  )
}
