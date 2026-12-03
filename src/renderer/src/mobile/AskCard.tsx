// The thread's questions, one at a time; the answers go back in a single message.
import { useState } from 'react'
import { back, complete, composeAnswers, next, pick, start, write } from '../../../shared/ask-answer.ts'
import type { AskQuestion } from '../../../shared/ask-types.ts'
import { askHeadline, shownContext, shownWhy } from '../../../shared/ask-display.ts'
import { useAction } from './ui.tsx'

export function AskCard({ questions, answer }: {
  questions: AskQuestion[]
  /** text is the message; the first question tells the computer which card was answered */
  answer: (text: string, answerTo: string) => Promise<unknown>
}) {
  const [s, setS] = useState(() => start(questions.length))
  const { busy, error, run } = useAction()
  const q = questions[s.at]
  if (!q) return null
  const several = questions.length > 1
  const current = s.answers[s.at]
  const why = shownWhy(q.why)
  const doing = shownContext(questions[0].context)
  const last = s.at === questions.length - 1
  const send = (): void => {
    const text = several ? composeAnswers(questions, s.answers) : s.answers[0].trim()
    void run(() => answer(text, questions[0].text))
  }
  return (
    <section className="m-ask">
      <div className="m-author">
        <span className="pstatus pstatus-waiting" aria-hidden="true" />
        Aguardando você{several && ` (${s.at + 1} de ${questions.length})`}
      </div>
      <p className="m-question">{askHeadline(q.text)}</p>
      {why && <p className="m-why">{why}</p>}
      {q.options?.map((option, i) => (
        <button
          key={option} className={`m-option${current === option && !s.typed[s.at] ? ' picked' : ''}`}
          onClick={() => setS(pick(s, option))}
        >
          <span>{option}{q.recommended && i === 0 && <em> (recomendada)</em>}</span>
          {q.effects?.[i] && <small>{q.effects[i]}</small>}
        </button>
      ))}
      <input
        value={s.typed[s.at] ? current : ''} placeholder="Ou escreva a resposta"
        onChange={e => setS(write(s, e.target.value))}
      />
      {error && <p className="m-error">{error}</p>}
      <div className="m-actions">
        {s.at > 0 && <button className="m-btn" onClick={() => setS(back(s))}>Anterior</button>}
        {!last && <button className="m-btn primary" disabled={!current.trim()} onClick={() => setS(next(s))}>Próxima</button>}
        {last && <button className="m-btn primary" disabled={!complete(s) || busy} onClick={send}>Responder</button>}
      </div>
      {doing && <p className="m-why"><strong>O que ela fazia:</strong> {doing}</p>}
    </section>
  )
}
