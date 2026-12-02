import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mediaKindOf, mediaMentions } from './media-kinds.ts'

test('mediaKindOf knows images, sounds and videos', () => {
  assert.deepEqual(['a.PNG', 'b.webp', 'c.mp3', 'd.wav', 'e.ogg', 'f.m4a', 'g.webm'].map(mediaKindOf), [
    'image', 'image', 'audio', 'audio', 'audio', 'audio', 'video'
  ])
  assert.deepEqual(['a.txt', 'a.svg', 'png', 'a.constructor'].map(mediaKindOf), [null, null, null, null])
})

test('mediaMentions finds names in commands and messages', () => {
  const has = (text: string, path: string) => assert.ok(mediaMentions(text).includes(path), `${path} in ${text}: ${mediaMentions(text)}`)
  has('ffmpeg -y -i in.wav out/final.mp3', 'out/final.mp3')
  has('ffmpeg -y -i in.wav out/final.mp3', 'in.wav')
  has('python tts.py --out="amostras/voz da Ana.mp3"', 'amostras/voz da Ana.mp3')
  has("sox 'minha pasta/a.wav' b.ogg", 'minha pasta/a.wav')
  has('Salvei em C:\\Users\\ana\\saida\\capa.png.', 'C:\\Users\\ana\\saida\\capa.png')
  has('Ouça `amostras/gancho 1.mp3` e diga', 'amostras/gancho 1.mp3')
  has('wrote /tmp/x/shot.png', '/tmp/x/shot.png')
})

test('mediaMentions ignores addresses, shares, patterns, variables and look-alikes', () => {
  for (const text of [
    'curl https://exemplo.com/a.png',
    'veja \\\\servidor\\x.png',
    'ffmpeg -i frames/frame-%04d.png',
    'cp $OUT.png',
    'leia notes.txt e app.png.bak',
    'import logo from "./a.pngx"',
    'nada aqui'
  ])
    assert.deepEqual(mediaMentions(text), [], text)
})

test('mediaMentions reads both ends of a long output and stops at twenty', () => {
  const long = `começo.png ${'x '.repeat(100_000)}fim.mp4`
  assert.deepEqual(mediaMentions(long), ['começo.png', 'fim.mp4'])
  assert.equal(mediaMentions(Array.from({ length: 50 }, (_, i) => `${i}.png`).join(' ')).length, 20)
})
