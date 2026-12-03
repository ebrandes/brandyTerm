import { unlistedPrefix } from '../shared/model-support.ts'
import type { QueueRef } from '../shared/queued-message.ts'
import type { AgentInfo, Attachment, Project, Thread } from '../shared/types.ts'
import { prefixProblem } from './coordinator-pick.ts'
import { cancelQueued, editQueued, takeQueued, type QueueOwner } from './message-queue.ts'
import { threadProblem } from './thread-pick.ts'

/** What the user can do with a message still waiting: cancel it, edit it, or send an unsent one. */

export interface QueueHost {
  state: { projects: Project[]; agents: AgentInfo[] }
  installed(): Map<AgentInfo['id'], string[]>
  sendToThread(p: Project, threadId: string, text: string, atts: Attachment[], raw?: boolean, byUser?: boolean): void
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

/** a prefix is checked as when a message is sent: a bad one refuses the change */
function checkPrefix(host: QueueHost, thread: Thread | undefined, text: string, files: boolean): void {
  const why = unlistedPrefix(text, files, thread?.agent, host.state.agents) ?? (thread ? threadProblem(thread, text, files) : prefixProblem(text, files, host.installed()))
  if (why) throw new Error(why)
}

const threadOf = (p: Project, ref: QueueRef): Thread | undefined => (ref.threadId ? p.threads.find((t) => t.id === ref.threadId) : undefined)

export function editMessage(host: QueueHost, ref: QueueRef & { text: string }): void {
  const found = find(host, ref)
  const item = found?.owner.queued?.find((q) => q.id === ref.id)
  if (!found || !item) return
  checkPrefix(host, threadOf(found.p, ref), ref.text.trim(), !!item.attachments?.length)
  if (editQueued(found.owner, ref.id, ref.text)) host.touch()
}

/** only unsent (held) messages; the normal send path queues it again when its owner is busy */
export function resendMessage(host: QueueHost, ref: QueueRef): void {
  const found = find(host, ref)
  if (!found?.owner.queued?.some((q) => q.id === ref.id && q.state === 'held')) return
  const item = takeQueued(found.owner, ref.id)!
  const atts = item.attachments ?? []
  if (ref.threadId) host.sendToThread(found.p, ref.threadId, item.text, atts, !!item.raw, !!item.byUser)
  else host.sendToCoordinator(found.p, item.text, atts)
  host.touch()
}
