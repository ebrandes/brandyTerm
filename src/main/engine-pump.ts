import type { Attachment, Message, Project, Thread } from '../shared/types.ts'
import type { RunHandle } from './adapters/types.ts'
import { pumpThreads, runningCount } from './thread-pump.ts'
import type { MemoryGate } from './memory-gate.ts'
import { firstPrompt } from './phases.ts'
import { blockedBy, wakeIdle } from './thread-peer.ts'
import { holdAll } from './message-queue.ts'
import { maybeSynthesize } from './synthesis.ts'
import type { ThreadApprovals } from './approvals.ts'

/** What the queue wiring needs from the engine. */
export interface EnginePumpHost {
  handles: Map<string, RunHandle>
  startThread(p: Project, t: Thread, prompt: string, direct: boolean, attachments?: Attachment[]): void
  msg(author: Message['author'], text: string, extra?: Partial<Message>): Message
  touch(): void
  approvals: ThreadApprovals
  pump(p: Project): void
  state: { projects: Project[] }
  gate: Pick<MemoryGate, 'request' | 'started'>
}

/** Starts the queued threads of one project, waking idle ones that have messages waiting, while the memory gate admits. */
export function pumpProject(host: EnginePumpHost, p: Project): void {
  // the gate decides for the whole machine: the running threads of every project count
  const admit = () => host.gate.request(runningCount(host.handles, host.state.projects))
  const started = (t: Thread) => host.gate.started(t.id, () => host.handles.get(t.id)?.pid?.())
  pumpThreads(
    {
      handles: host.handles,
      admit,
      start: (q, t) => host.startThread(q, t, firstPrompt(q, t), false, t.attachments),
      started,
      fail: (q, text, t) => void q.messages.push(host.msg('system', text, t ? { threads: [t.id] } : undefined)),
      touch: () => host.touch(),
      wake: (q) =>
        wakeIdle(q, admit, (a, text, extra) => host.msg(a, text, extra), (t, prompt, files) => {
          host.startThread(q, t, prompt, q.synthesized.includes(t.requestId), files)
          started(t)
        }),
      blocked: blockedBy
    },
    p
  )
}

/** Cancels a thread that has not finished: stops its run, drops its approval and lets its request wrap up. */
export function cancelThreadRun(host: EnginePumpHost & Parameters<typeof maybeSynthesize>[0], p: Project, t: Thread): void {
  t.state = 'cancelled'
  t.note = 'Cancelado'
  t.watch = undefined
  host.approvals.drop(t)
  host.handles.get(t.id)?.cancel()
  // a thread still waiting its turn has no run to hold its messages
  holdAll(t)
  maybeSynthesize(host, p, t.requestId)
  host.pump(p)
  host.touch()
}
