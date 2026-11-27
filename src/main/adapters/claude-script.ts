import type { AgentEvent } from './types.ts'

/**
 * With Code Mode the model's script call never shows up as a tool_use: only the calls made from
 * inside it do, and a script that just waits (a sleep on a render) sends nothing for minutes. The
 * partial stream still tells it apart: a model message that stops to use a tool without having
 * announced one. It counts as running until the model speaks again.
 */
export function hiddenScript(onEvent: (e: AgentEvent) => void) {
  let sawTool = false
  let open: string | undefined
  let count = 0
  return (event: any): void => {
    if (event?.type === 'message_start') {
      if (open) onEvent({ kind: 'progress', id: open, done: true })
      open = undefined
      sawTool = false
    } else if (event?.type === 'content_block_start') {
      if (event.content_block?.type === 'tool_use') sawTool = true
    } else if (event?.type === 'message_delta' && event.delta?.stop_reason === 'tool_use' && !sawTool && !open) {
      open = `script:${++count}`
      onEvent({ kind: 'progress', id: open, label: 'script do Code Mode' })
    }
  }
}
