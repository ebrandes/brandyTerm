// A conversation, newest at the bottom.
import { useState } from 'react'
import type { Message } from '../../../shared/types.ts'
import { MobileRich } from './MobileRich.tsx'
import { messageText } from './thread-view.ts'
import { summaryLines } from '../summary-view.ts'
import { askHeadline, shownWhy } from '../../../shared/ask-display.ts'

const PAGE = 30

const AUTHOR: Record<Message['author'], string> = {
  user: 'Você', coordinator: 'Coordenador', agent: 'Thread', system: 'Sistema'
}

export function Messages({ messages, openThread }: { messages: Message[]; openThread?: (threadId: string) => void }) {
  const [count, setCount] = useState(PAGE)
  return (
    <div className="m-messages">
      {messages.length > count && (
        <button className="m-btn link" onClick={() => setCount(count + PAGE)}>Ver mensagens anteriores</button>
      )}
      {messages.slice(-count).map(m => (
        <article key={m.id} className={`m-msg ${m.author}${m.isError ? ' failed' : ''}`}>
          <div className="m-author">{AUTHOR[m.author]}</div>
          <MobileRich text={messageText(m)} />
          {m.summaries?.map((s, i) => (
            <details key={i}><summary>{s.title}</summary><MobileRich text={[s.text, ...summaryLines(s).map(l => `**${l.label}:** ${l.text}`)].join('\n\n')} /></details>
          ))}
          {openThread && m.threads?.map(id => (
            <button key={id} className="m-btn small" onClick={() => openThread(id)}>Abrir thread</button>
          ))}
          {openThread && m.ask && (
            <button className="m-btn small" onClick={() => openThread(m.ask!.threadId)}>
              {m.ask.title && `Thread “${m.ask.title}” pergunta: `}{askHeadline(m.ask.question)} — responder na thread
            </button>
          )}
          {shownWhy(m.ask?.why) && <p className="m-why">{shownWhy(m.ask?.why)}</p>}
        </article>
      ))}
    </div>
  )
}
