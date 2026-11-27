import type { QueuedMessage } from '../shared/queued-message.ts'
import type { Project } from '../shared/types.ts'
import { holdAll, takeBatch } from './message-queue.ts'

export interface ChainHost {
  /** the tail of each project's chain of coordinator jobs */
  chains: Map<string, Promise<void>>
  fail(p: Project, text: string): void
  touch(): void
  /** sends queued messages to the coordinator now, in one turn (it chains its own job) */
  deliver(p: Project, items: QueuedMessage[]): void
}

/**
 * Runs the coordinator's jobs of a project one after another. The user's queued messages wait
 * until nothing else is chained, then go out together, so a request and what completes it are
 * read in the same turn; a job that throws leaves them unsent.
 */
export function chainJob(host: ChainHost, p: Project, job: () => Promise<void>): void {
  const prev = host.chains.get(p.id) ?? Promise.resolve()
  const next: Promise<void> = prev
    .then(job)
    .catch((e) => {
      host.fail(p, `Erro interno do coordenador: ${String(e)}`)
      holdAll(p)
    })
    .finally(() => {
      if (host.chains.get(p.id) === next) {
        host.chains.delete(p.id)
        p.busy = false
        const batch = takeBatch(p)
        if (batch.length) host.deliver(p, batch)
      }
      host.touch()
    })
  host.chains.set(p.id, next)
  p.busy = true
  host.touch()
}
