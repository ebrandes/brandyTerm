import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { LOGO_CANDIDATES, LOGO_MAX, findLogo, iconDataUrl, logoCache } from './project-logo.ts'

const folder = (files: Record<string, string | number>) => {
  const dir = mkdtempSync(join(tmpdir(), 'logo-'))
  for (const [rel, body] of Object.entries(files)) {
    const file = join(dir, rel)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, typeof body === 'number' ? Buffer.alloc(body) : body)
  }
  return dir
}

test('a lista de candidatos segue a ordem do spec', () => {
  assert.deepEqual(LOGO_CANDIDATES.slice(0, 3), ['logo.svg', 'logo.png', 'icon.svg'])
  assert.equal(LOGO_CANDIDATES.length, 15)
  assert.equal(LOGO_CANDIDATES.at(-1), 'resources/icon.png')
})

test('acha public/favicon.svg quando só ele existe', () => {
  const dir = folder({ 'public/favicon.svg': '<svg/>' })
  assert.equal(findLogo(dir), join(dir, 'public/favicon.svg'))
  rmSync(dir, { recursive: true })
})

test('prefere logo.svg a public/favicon.svg', () => {
  const dir = folder({ 'public/favicon.svg': '<svg/>', 'logo.svg': '<svg/>' })
  assert.equal(findLogo(dir), join(dir, 'logo.svg'))
  rmSync(dir, { recursive: true })
})

test('ignora pasta chamada logo.png e arquivo acima de 512 KB', () => {
  const dir = folder({ 'logo.png/x': 'a', 'logo.svg': LOGO_MAX + 1, 'icon.png': 10 })
  assert.equal(findLogo(dir), join(dir, 'icon.png'))
  rmSync(dir, { recursive: true })
})

test('sem pasta ou sem logo: null', () => {
  assert.equal(findLogo('/nao/existe/mesmo'), null)
  const dir = folder({ 'README.md': 'x' })
  assert.equal(findLogo(dir), null)
  rmSync(dir, { recursive: true })
})

test('data URL com o MIME da extensão; nada grande demais nem de tipo estranho', () => {
  const dir = folder({ 'a.svg': '<svg/>', 'b.ico': 4, 'c.txt': 'x', 'd.png': LOGO_MAX + 1 })
  assert.equal(iconDataUrl(join(dir, 'a.svg')), `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`)
  assert.match(iconDataUrl(join(dir, 'b.ico')) ?? '', /^data:image\/x-icon;base64,/)
  assert.equal(iconDataUrl(join(dir, 'c.txt')), null)
  assert.equal(iconDataUrl(join(dir, 'd.png')), null)
  assert.equal(iconDataUrl(join(dir, 'nada.png')), null)
  rmSync(dir, { recursive: true })
})

test('o cache só relê o arquivo quando o mtime muda', () => {
  const dir = folder({ 'logo.svg': '<svg/>' })
  const cache = logoCache()
  let reads = 0
  const read = (f: string) => (reads++, iconDataUrl(f))
  const first = cache.get(join(dir, 'logo.svg'), read)
  assert.ok(first)
  assert.equal(cache.get(join(dir, 'logo.svg'), read), first)
  assert.equal(reads, 1)
  writeFileSync(join(dir, 'logo.svg'), '<svg id="b"/>')
  utimesSync(join(dir, 'logo.svg'), new Date(), new Date(Date.now() + 5000))
  assert.notEqual(cache.get(join(dir, 'logo.svg'), read), first)
  assert.equal(reads, 2)
  rmSync(dir, { recursive: true })
})
