import type { QueueRef } from '../shared/queued-message.ts'
import type { Attachment, Project } from '../shared/types.ts'
import { cancelQueued, editQueued, takeQueued, type QueueOwner } from './message-queue.ts'

/** What the user can do with a message still waiting: cancel it, edit it, or send an unsent one. */

export interface QueueHost {
  state: { projects: Project[] }
  sendToThread(p: Project, threadId: string, text: string, atts: Attachment[], raw?: boolean): void
  sendToCoordinator(p: Project, text: string, atts: Attachment[]): void
  touch(): void
}

function find(host: QueueHost, ref: QueueRef): { p: Project; owner: QueueOwner } | undefined {
  const p = host.state.projects.find((x) => x.id === ref.projectId)
  const owner = ref.threadId ? p?.threads.find((t) => t.id === ref.threadId) : p
  return p && owner ? { p, owner } : undefined
}

export function cancelMessage(host: QueueHost, ref: QueueRef): void {
  const found = find(host, ref)
  if (found && cancelQueued(found.owner, ref.id)) host.touch()
}

export function editMessage(host: QueueHost, ref: QueueRef & { text: string }): void {
  const found = find(host, ref)
  if (found && editQueued(found.owner, ref.id, ref.text)) host.touch()
}

/** only unsent (held) messages; the normal send path queues it again when its owner is busy */
export function resendMessage(host: QueueHost, ref: QueueRef): void {
  const found = find(host, ref)
  if (!found?.owner.queued?.some((q) => q.id === ref.id && q.state === 'held')) return
  const item = takeQueued(found.owner, ref.id)!
  const atts = item.attachments ?? []
  if (ref.threadId) host.sendToThread(found.p, ref.threadId, item.text, atts, !!item.raw)
  else host.sendToCoordinator(found.p, item.text, atts)
  host.touch()
}
