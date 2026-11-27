import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRunLog } from './run-log.ts'

function setup() {
  let now = 0
  const lines: [string, Record<string, unknown>][] = []
  const log = createRunLog({ thread: 't1' }, () => now, (_area, _level, msg, data) => void lines.push([msg, data as Record<string, unknown>]))
  return { log, lines, wait: (secs: number) => (now += secs * 1000) }
}

test('a long command leaves its start, the silence, its duration and the end of the run', () => {
  const { log, lines, wait } = setup()
  log.event({ kind: 'activity', text: '$ sleep 400', id: 'a' })
  wait(400)
  log.event({ kind: 'tool-end', id: 'a' })
  log.end(true)
  assert.deepEqual(
    lines.map(([msg]) => msg),
    ['run start', 'tool start', 'silence', 'tool end', 'run end']
  )
  assert.deepEqual(lines[2][1], { thread: 't1', ms: 400_000, endedBy: 'tool-end', tool: '$ sleep 400' })
  assert.equal(lines[3][1].ms, 400_000)
})

test('heartbeats are not logged, and nothing the model or a tool said goes to the log', () => {
  const { log, lines, wait } = setup()
  log.event({ kind: 'progress', id: 'a', label: 'Bash', elapsed: 29 })
  wait(30)
  log.event({ kind: 'progress', id: 'a', label: 'Bash', elapsed: 59 })
  log.event({ kind: 'text', text: 'segredo do modelo' })
  log.event({ kind: 'done', ok: false, text: 'resposta', error: 'erro com detalhe' })
  log.end(false)
  log.event({ kind: 'alive' })
  assert.deepEqual(
    lines.map(([msg]) => msg),
    ['run start', 'tool start', 'run end']
  )
  assert.doesNotMatch(JSON.stringify(lines), /segredo|resposta|detalhe/)
})
