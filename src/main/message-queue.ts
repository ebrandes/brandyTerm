import { randomUUID } from 'node:crypto'
import type { QueuedMessage } from '../shared/queued-message.ts'
import type { Attachment } from '../shared/types.ts'

/** The waiting line of a thread or of a project's coordinator. */
export interface QueueOwner {
  queued?: QueuedMessage[]
}

/** an empty queue is not kept on the owner (nor saved with it) */
function keep(owner: QueueOwner, list: QueuedMessage[]): void {
  owner.queued = list.length ? list : undefined
}

export function enqueueMessage(owner: QueueOwner, m: { text: string; attachments?: Attachment[]; raw?: boolean; byUser?: boolean }): QueuedMessage {
  const item: QueuedMessage = {
    id: randomUUID(),
    text: m.text,
    attachments: m.attachments?.length ? m.attachments : undefined,
    time: new Date().toISOString(),
    raw: m.raw || undefined,
    byUser: m.byUser || undefined,
    state: 'queued'
  }
  keep(owner, [...(owner.queued ?? []), item])
  return item
}

export function takeQueued(owner: QueueOwner, id: string): QueuedMessage | undefined {
  const item = owner.queued?.find((q) => q.id === id)
  if (item) keep(owner, owner.queued!.filter((q) => q !== item))
  return item
}

export const cancelQueued = (owner: QueueOwner, id: string): boolean => !!takeQueued(owner, id)

/** false when the item is gone (already delivered) or the new text would leave an empty message */
export function editQueued(owner: QueueOwner, id: string, text: string): boolean {
  const item = owner.queued?.find((q) => q.id === id)
  const next = text.trim()
  if (!item || (!next && !item.attachments?.length)) return false
  // an edited slash command that no longer is one is ordinary text again
  if (item.raw && !next.startsWith('/')) item.raw = undefined
  item.text = next
  item.byUser = true
  return true
}

/** the next message to deliver; held ones never go out by themselves */
export const nextQueued = (owner: QueueOwner): QueuedMessage | undefined => owner.queued?.find((q) => q.state === 'queued')

/** What goes out together at the end of a turn: the queued messages in order; a slash command goes alone. */
export function takeBatch(owner: QueueOwner): QueuedMessage[] {
  const waiting = (owner.queued ?? []).filter((q) => q.state === 'queued')
  const stop = waiting.findIndex((q) => q.raw)
  const batch = stop < 0 ? waiting : waiting.slice(0, Math.max(stop, 1))
  for (const q of batch) takeQueued(owner, q.id)
  return batch
}

export function holdAll(owner: QueueOwner): void {
  for (const q of owner.queued ?? []) q.state = 'held'
}

/** puts items taken from the queue back at its front, in their order */
export function putBack(owner: QueueOwner, items: QueuedMessage[]): void {
  if (items.length) keep(owner, [...items, ...(owner.queued ?? [])])
}
