import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupMedia, mediaCount, threadMedia } from './media-items.ts'
import { thumbUrl } from './artifacts.ts'
import type { Thread } from '../../shared/types.ts'

const at = (m: number) => `2026-12-01T10:0${m}:00.000Z`
const thread = {
  id: 't 1',
  files: [
    { path: 'src/a.ts', op: 'edit', at: at(0) },
    { path: 'out/voz.mp3', op: 'write', at: at(2), step: 'Gerar amostras' },
    { path: 'node_modules/x/demo.png', op: 'write', at: at(2) },
    { path: 'capa 1.png', op: 'write', at: at(4), step: 'Etapa que saiu do plano' }
  ],
  cited: [{ id: 'abc', path: 'D:\\fora\\clip.mp4', name: 'clip.mp4', kind: 'video', at: at(3), step: 'Gerar amostras' }]
} as unknown as Thread

test('threadMedia joins project files and cited media, oldest first, with their URLs', () => {
  const items = threadMedia('proj', thread)
  assert.deepEqual(items.map((m) => [m.name, m.kind, m.url]), [
    ['voz.mp3', 'audio', 'brandy-art://p/proj/out/voz.mp3'],
    ['clip.mp4', 'video', 'brandy-art://m/proj/t%201/abc'],
    ['capa 1.png', 'image', 'brandy-art://p/proj/capa%201.png']
  ])
  assert.equal(items[1].path, undefined)
  assert.equal(thumbUrl(items[2].url, at(4)), `brandy-art://p/proj/capa%201.png?thumb=160&v=${encodeURIComponent(at(4))}`)
})

test('groupMedia puts each media under its step, even while the plan says it another way', () => {
  const todos = [{ text: 'Ler' }, { text: 'Gerando amostras (volta 2)', key: 'Gerar amostras' }]
  const { steps, rest } = groupMedia(threadMedia('proj', thread), todos)
  assert.deepEqual(steps.map((s) => s.map((m) => m.name)), [[], ['voz.mp3', 'clip.mp4']])
  assert.deepEqual(rest.map((m) => m.name), ['capa 1.png'])
  assert.equal(mediaCount(1), '1 mídia')
  assert.equal(mediaCount(3), '3 mídias')
})
