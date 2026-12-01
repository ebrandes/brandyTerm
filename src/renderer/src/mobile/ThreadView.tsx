// One thread: what it is doing now, what it asks, and the conversation with it.
import type { Project, Thread } from '../../../shared/types.ts'
import { AskCard } from './AskCard.tsx'
import { Approval } from './Approval.tsx'
import { Composer } from './Composer.tsx'
import { LogView } from './LogView.tsx'
import { Messages } from './Messages.tsx'
import type { HostLink } from './link.ts'
import type { Go } from './nav.ts'
import { Scroller } from './Scroller.tsx'
import { ThreadMark } from './Status.tsx'
import { UsageChips } from '../components/UsageChips.tsx'
import { stateLabel, threadQuestions } from './thread-view.ts'
import { Header, Offline, useAction } from './ui.tsx'

const STEPS = 8
const MARK = { pending: '○', in_progress: '◐', completed: '●' } as const

function Activity({ thread }: { thread: Thread }) {
  const live = thread.state === 'running' || thread.state === 'waiting'
  if (!live || (!thread.todos.length && !thread.steps.length && !thread.tool)) return null
  return (
    <details className="m-activity" open>
      <summary>Atividade ao vivo</summary>
      {thread.todos.map((t, i) => <div key={i} className={`m-todo ${t.status}`}>{MARK[t.status]} {t.text}</div>)}
      <LogView lines={[...thread.steps.slice(-STEPS), ...(thread.tool ? [`▶ ${thread.tool.label}`] : [])].join('\n').split('\n')} />
    </details>
  )
}

export function ThreadView({ link, project, thread, go, onBack }: {
  link: HostLink; project: Project; thread: Thread; go: Go; onBack: () => void
}) {
  const ids = { projectId: project.id, threadId: thread.id }
  const send = (text: string, answerTo?: string): Promise<unknown> =>
    link.request('chat:send', { ...ids, text, ...(answerTo === undefined ? {} : { answerTo }) })
  const { busy, error, run } = useAction()
  const questions = threadQuestions(thread)
  const active = thread.state === 'running' || thread.state === 'queued' || thread.state === 'waiting'
  const cancel = (): void => {
    if (window.confirm(`Parar a thread “${thread.title}”?`)) void run(() => link.request('thread:cancel', ids))
  }
  return (
    <>
      <Header
        title={thread.title} onBack={onBack}
        sub={<><ThreadMark thread={thread} /><span className="m-crumb">{stateLabel(thread)} · {project.name}</span></>}
      >
        <button className="m-btn small" onClick={() => go({ at: 'browser', id: link.host.machine.id })}>Navegador</button>
      </Header>
      <Offline link={link} />
      <Scroller follow waiting={!!thread.approval || questions.length > 0}>
        <Messages messages={thread.messages} />
        <Activity thread={thread} />
        <UsageChips t={thread} />
        {!!thread.logins?.length && (
          <p className="m-banner">Esta thread espera um login. Use o botão “Navegador” se a página estiver aberta lá.</p>
        )}
        {thread.approval && (
          <Approval
            key={thread.approval.id} approval={thread.approval}
            decide={decision => link.request('thread:approve', { ...ids, id: thread.approval!.id, decision })}
          />
        )}
        {questions.length > 0 && <AskCard key={questions[0].text} questions={questions} answer={send} />}
        {error && <p className="m-error">{error}</p>}
        <div className="m-actions">
          {!active && !thread.reporting && (
            <button className="m-btn small" disabled={busy} onClick={() => void run(() => link.request('thread:report', ids))}>
              Enviar resumo ao coordenador
            </button>
          )}
          {thread.reporting && <span className="m-hint">Escrevendo resumo…</span>}
          {active && <button className="m-btn small danger" disabled={busy} onClick={cancel}>Parar thread</button>}
        </div>
      </Scroller>
      <Composer placeholder="Mensagem para a thread" disabled={link.status !== 'online'} send={text => send(text)} />
    </>
  )
}
