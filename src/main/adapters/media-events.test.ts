import { test } from 'node:test'
import assert from 'node:assert/strict'
import { codexMedia, mediaEvents } from './media-events.ts'
import type { AgentEvent } from './types.ts'

function sink() {
  const got: AgentEvent[] = []
  return { got, emit: (e: AgentEvent) => void got.push(e) }
}
const png = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }

test('a command names its media only when its result arrives, together with what it printed', () => {
  const { got, emit } = sink()
  const media = mediaEvents(emit)
  media.use({ id: '1', name: 'Bash', input: { command: 'python tts.py -o out/a.mp3' } })
  assert.deepEqual(got, [])
  media.result({ tool_use_id: '1', content: [{ type: 'text', text: 'saved out/b.wav' }] })
  assert.deepEqual(got, [{ kind: 'media', paths: ['out/a.mp3', 'out/b.wav'], from: 'tool' }])
})

test('an image a tool returns is passed on, except one the agent only opened', () => {
  const { got, emit } = sink()
  const media = mediaEvents(emit)
  media.use({ id: 's', name: 'mcp__browser__screenshot', input: {} })
  media.result({ tool_use_id: 's', content: [png] })
  assert.deepEqual(got, [{ kind: 'image', mime: 'image/png', data: 'AAAA' }])
  got.length = 0
  media.use({ id: 'r', name: 'Read', input: { file_path: '/x/shot.png' } })
  media.result({ tool_use_id: 'r', content: [png] })
  assert.deepEqual(got, [{ kind: 'media', paths: ['/x/shot.png'], from: 'tool' }])
})

test('what the thread says counts as cited; what a subagent says counts as tool output', () => {
  const { got, emit } = sink()
  const media = mediaEvents(emit)
  media.said('Pronto: `saida/voz.mp3`', false)
  media.said('achei velho.png', true)
  media.said('sem mídia', false)
  assert.deepEqual(got.map((e) => e.kind === 'media' && e.from), ['text', 'tool'])
})

test('codex items give media from messages, commands and tool results', () => {
  const { got, emit } = sink()
  codexMedia({ type: 'agent_message', text: 'veja a.png' }, emit)
  codexMedia({ type: 'command_execution', command: 'ffmpeg -i x.wav y.mp3', aggregated_output: '' }, emit)
  codexMedia({ type: 'mcp_tool_call', result: { content: [{ type: 'image', mimeType: 'image/png', data: 'BB' }] } }, emit)
  codexMedia({ type: 'reasoning', text: 'z.png' }, emit)
  assert.deepEqual(got, [
    { kind: 'media', paths: ['a.png'], from: 'text' },
    { kind: 'media', paths: ['x.wav', 'y.mp3'], from: 'tool' },
    { kind: 'image', mime: 'image/png', data: 'BB' }
  ])
})
