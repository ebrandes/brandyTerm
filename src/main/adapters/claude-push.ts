import type { AgentEvent } from './types.ts'

type Done = Extract<AgentEvent, { kind: 'done' }>

/**
 * Follows the messages sent into a running Claude turn. The CLI reports each one by its uuid
 * (`command_lifecycle`): read inside the current turn, it adds no result; read after that turn's
 * answer, it opens another turn with its own result, and only the last one ends the run.
 */
export function claudePush(firstUuid: string) {
  /** only a CLI that reports the first message's lifecycle takes more of them */
  let capable = false
  let over = false
  const waiting = new Set<string>()
  const read = new Set<string>()
  const texts: string[] = []
  let held: Done | undefined

  const finish = (done: Done): Done => {
    over = true
    return { ...done, text: [...texts, done.text].filter(Boolean).join('\n\n') }
  }

  return {
    /** returns the run's end when a dropped message releases a held result */
    observe(ev: any): Done | undefined {
      if (ev?.type !== 'command_lifecycle') return undefined
      const id = String(ev.command_uuid)
      if (id === firstUuid) capable = true
      if (!waiting.has(id)) return undefined
      if (ev.state === 'started' || ev.state === 'completed') {
        waiting.delete(id)
        read.add(id)
      } else if (ev.state === 'cancelled' || ev.state === 'discarded') {
        waiting.delete(id)
        if (held && !waiting.size) {
          texts.pop()
          return finish(held)
        }
      }
      return undefined
    },
    /** the run goes on past an end already given (background work): it takes messages again */
    reopen(): void {
      over = false
      held = undefined
      texts.length = 0
    },
    /** registers a message about to be sent; undefined when this run cannot take it */
    add(uuid: string): (() => boolean) | undefined {
      if (!capable || over) return undefined
      waiting.add(uuid)
      return () => read.has(uuid)
    },
    /** a turn's result: the run's end, or undefined while a sent message still has its turn to come */
    result(done: Done): Done | undefined {
      if (done.ok && waiting.size) {
        held = done
        texts.push(done.text)
        return undefined
      }
      return finish(done)
    }
  }
}
