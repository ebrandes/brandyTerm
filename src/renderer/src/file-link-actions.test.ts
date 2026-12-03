import test from 'node:test'
import assert from 'node:assert/strict'
import { fileMenu, linkRoot, linkTarget, missingPaths, revealLabel } from './file-link-actions.ts'

const file = (rel: string | undefined, canOpen = true) => ({ path: '/p/x', kind: 'file' as const, rel, canOpen })

test('a click always opens the preview, whatever the type and wherever the file is', () => {
  for (const rel of ['a.md', 'a.txt', 'a.pdf', 'a.zip', 'a.exe', 'b/c.mp4', 'sem-extensao'])
    assert.deepEqual(linkTarget('p1', { path: `/p/${rel}`, kind: 'file', rel, canOpen: false }), { projectId: 'p1', path: rel }, rel)
})

test('outside the project, in the general chat and for folders the preview reads the disk path', () => {
  const outside = { path: 'C:\\Users\\a\\Documents\\PLANO.md', kind: 'file' as const, canOpen: true }
  assert.deepEqual(linkTarget('p1', outside), { disk: outside.path })
  assert.deepEqual(linkTarget('-', file('a.md')), { disk: '/p/x' })
  assert.deepEqual(linkTarget('p1', { path: '/p/d', kind: 'dir', rel: 'd', canOpen: true }), { disk: '/p/d' })
})

const labels = (items: ReturnType<typeof fileMenu>) => items.map((i) => i.label)
const off = (items: ReturnType<typeof fileMenu>) => items.filter((i) => i.disabled).map((i) => i.id)

test('the menu of a file the viewer shows: preview, show in folder, open, copy', () => {
  const items = fileMenu(file('a.md'))
  assert.equal(revealLabel, 'Mostrar na pasta')
  assert.deepEqual(labels(items), ['Abrir prévia', 'Mostrar na pasta', 'Abrir', 'Copiar caminho'])
  assert.deepEqual(items.map((i) => i.id), ['view', 'reveal', 'open', 'copy'])
  assert.equal(items.at(-1)?.separated, true)
  assert.deepEqual(off(items), [])
})

test('what the default app may not open still previews, and the menu says why it will not open', () => {
  const zip = fileMenu(file('a.zip', false))
  assert.deepEqual(labels(zip), ['Abrir prévia', 'Mostrar na pasta', 'Abrir', 'Copiar caminho'])
  assert.deepEqual(off(zip), ['open'])
  assert.match(zip.find((i) => i.id === 'open')!.disabled!, /não são abertos/)
})

test('the menu of a missing file only copies', () => {
  const items = fileMenu(null)
  assert.deepEqual(labels(items), ['Mostrar na pasta', 'Abrir', 'Copiar caminho'])
  assert.deepEqual(off(items), ['reveal', 'open'])
  assert.equal(items[0].disabled, 'Arquivo não encontrado')
})

test('missing: sure paths answered with nothing; never what got no answer', () => {
  const paths = ['src/a.ts', 'api.files', '/tmp/x', 'b/c.md']
  assert.deepEqual([...missingPaths('p1', paths, [null, null, null, file('b/c.md')])], ['src/a.ts', '/tmp/x'])
  assert.deepEqual([...missingPaths('p1', paths, [])], [])
  // without a project folder a relative path cannot be checked
  assert.deepEqual([...missingPaths('-', paths, [null, null, null, null])], ['/tmp/x'])
})

test('a place without a real project folder only resolves absolute paths', () => {
  assert.equal(linkRoot({ id: 'p1', path: '/p', demo: false }), 'p1')
  assert.equal(linkRoot({ id: 'p1', path: '/p', demo: true }), '-')
  assert.equal(linkRoot({ id: 'p1', demo: false }), '-')
})
