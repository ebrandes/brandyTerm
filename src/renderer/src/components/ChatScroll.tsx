import type { ReactNode } from 'react'
import { ArrowDown } from 'lucide-react'
import type { useFollowScroll } from '../useFollowScroll'
import './chat-scroll.css'

/** The scrolling part of a conversation, with the way back to its end while the user reads further up. */
export function ChatScroll({ follow, children }: { follow: ReturnType<typeof useFollowScroll>; children: ReactNode }) {
  const label = follow.fresh ? 'Novidades abaixo' : 'Ir para o fim'
  return (
    <>
      <div className="chat-scroll" ref={follow.box} onScroll={follow.onScroll} onClickCapture={follow.onClickCapture}>
        <div className="chat-content" ref={follow.content}>
          {children}
        </div>
      </div>
      {follow.away && (
        <div className="jump-anchor">
          <button type="button" className={`jump-end${follow.fresh ? ' fresh' : ''}`} onClick={follow.toEnd}>
            <ArrowDown size={13} aria-hidden /> {label}
          </button>
        </div>
      )}
    </>
  )
}
