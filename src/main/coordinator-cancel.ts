// Cancelling what the coordinator is doing: the run in progress of each project and the mark that
// the job it belongs to was stopped.
import type { Message, Project } from '../shared/types.ts'
import { holdAll } from './message-queue.ts'

export const CANCELLED = 'cancelado'

interface Cancellable {
  cancel(): void
}

export class CoordinatorRuns {
  private runs = new Map<string, Cancellable>()
  private marks = new Set<string>()

  /** a new coordinator job starts clean; not per run, a job may make two */
  begin(id: string): void {
    this.marks.delete(id)
  }

  track(id: string, run: Cancellable): void {
    this.runs.set(id, run)
  }

  release(id: string, run: Cancellable): void {
    if (this.runs.get(id) === run) this.runs.delete(id)
  }

  /** with no run (the tasks are being routed) the mark alone keeps threads from opening */
  cancel(id: string): void {
    this.marks.add(id)
    this.runs.get(id)?.cancel()
  }

  stopped(id: string): boolean {
    return this.marks.has(id)
  }
}

export interface CancelHost {
  coord: CoordinatorRuns
  project(id: string): Project | undefined
  msg(author: Message['author'], text: string, extra?: Partial<Message>): Message
  fail(p: Project, text: string): void
  touch(): void
}

export function cancelCoordinator(engine: CancelHost, projectId: string): void {
  const p = engine.project(projectId)
  if (!p?.busy) return
  // what waits in line must not go out by itself once this job ends
  holdAll(p)
  engine.coord.cancel(p.id)
  engine.touch()
}

/** how a turn that returned no plan ends in the chat */
export function coordinatorFailed(engine: CancelHost, p: Project, error: string): void {
  holdAll(p)
  if (error === CANCELLED) p.messages.push(engine.msg('system', 'Pedido cancelado.'))
  else engine.fail(p, `O coordenador falhou. ${error}`)
}
