import type { Engine } from './engine.ts'
import type { QueueRef } from '../shared/queued-message.ts'
import { cancelMessage, editMessage, resendMessage } from './queue-actions.ts'
import { registry } from './rpc/registry.ts'
import { ruleOf } from './rpc/channels.ts'

/** a remote caller names the ids: everything is coerced to text */
const ref = (a: QueueRef): QueueRef => ({
  projectId: String(a.projectId),
  threadId: a.threadId ? String(a.threadId) : undefined,
  id: String(a.id)
})

/** the handlers for the messages waiting in line */
export function registerQueueIpc(engine: Engine): void {
  registry.add('queue:cancel', (a: QueueRef) => cancelMessage(engine, ref(a)), ruleOf('queue:cancel'))
  registry.add('queue:edit', (a: QueueRef & { text: string }) => editMessage(engine, { ...ref(a), text: String(a.text ?? '') }), ruleOf('queue:edit'))
  registry.add('queue:resend', (a: QueueRef) => resendMessage(engine, ref(a)), ruleOf('queue:resend'))
}
