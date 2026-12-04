import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IMAGE_MAX, deleteProjectImage, projectImageFile, saveProjectImage } from './project-icon-store.ts'

const tmp = () => mkdtempSync(join(tmpdir(), 'icons-'))

test('copia a imagem para <dir>/<id>.<ext> e acha de novo', () => {
  const src = tmp()
  const dir = join(tmp(), 'project-icons')
  writeFileSync(join(src, 'Logo.PNG'), 'png')
  assert.deepEqual(saveProjectImage(dir, 'p1', join(src, 'Logo.PNG')), { ok: true })
  assert.equal(readFileSync(join(dir, 'p1.png'), 'utf8'), 'png')
  assert.equal(projectImageFile(dir, 'p1'), join(dir, 'p1.png'))
  // a new pick with another type replaces the old file
  writeFileSync(join(src, 'b.svg'), '<svg/>')
  assert.deepEqual(saveProjectImage(dir, 'p1', join(src, 'b.svg')), { ok: true })
  assert.equal(existsSync(join(dir, 'p1.png')), false)
  assert.equal(projectImageFile(dir, 'p1'), join(dir, 'p1.svg'))
  deleteProjectImage(dir, 'p1')
  assert.equal(projectImageFile(dir, 'p1'), null)
  deleteProjectImage(dir, 'nunca-existiu')
  rmSync(src, { recursive: true })
})

test('recusa tipo fora da lista, arquivo grande demais e id estranho', () => {
  const src = tmp()
  const dir = join(tmp(), 'project-icons')
  writeFileSync(join(src, 'a.gif'), 'gif')
  writeFileSync(join(src, 'big.png'), Buffer.alloc(IMAGE_MAX + 1))
  writeFileSync(join(src, 'ok.webp'), 'w')
  assert.equal(saveProjectImage(dir, 'p1', join(src, 'a.gif')).ok, false)
  assert.equal(saveProjectImage(dir, 'p1', join(src, 'big.png')).ok, false)
  assert.equal(saveProjectImage(dir, '../fora', join(src, 'ok.webp')).ok, false)
  assert.equal(saveProjectImage(dir, 'p1', join(src, 'sumiu.png')).ok, false)
  assert.equal(projectImageFile(dir, 'p1'), null)
  rmSync(src, { recursive: true })
})
