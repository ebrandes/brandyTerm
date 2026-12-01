import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filesOf, guardWindowDrops, leftDropZone, toPending } from './dropped-files.ts'

const file = (name: string, type: string, body = 'x') => new File([body], name, { type })

/** what a Finder/Explorer drop hands over; `folders` are the indexes that are directories */
function transfer(files: File[], folders: number[] = []): DataTransfer {
  const items = files.map((f, i) => ({
    kind: 'file',
    getAsFile: () => f,
    webkitGetAsEntry: () => ({ isDirectory: folders.includes(i) })
  }))
  return { files, items, types: ['Files'], dropEffect: 'copy' } as unknown as DataTransfer
}

test('dropped files become attachments: images keep a preview, others keep the name', async () => {
  const dropped = [file('foto.png', 'image/png'), file('doc.pdf', 'application/pdf', '%PDF'), file('main.ts', '')]
  const items = await toPending(filesOf(transfer(dropped)))
  assert.deepEqual(items.map((i) => [i.name, i.image, i.mime]), [
    ['foto.png', true, 'image/png'],
    ['doc.pdf', false, 'application/pdf'],
    ['main.ts', false, '']
  ])
  assert.ok(items.every((i) => i.url.startsWith('blob:')))
  assert.equal(new Set(items.map((i) => i.key)).size, 3)
  assert.equal(await items[1].blob.text(), '%PDF')
})

test('a dropped folder is left out, the files beside it stay', () => {
  const dropped = [file('pasta', ''), file('a.txt', 'text/plain')]
  assert.deepEqual(filesOf(transfer(dropped, [0])).map((f) => f.name), ['a.txt'])
})

test('without items (file input) the file list is used as it is', () => {
  const data = { files: [file('a.txt', 'text/plain')], items: [] } as unknown as DataTransfer
  assert.deepEqual(filesOf(data).map((f) => f.name), ['a.txt'])
  assert.deepEqual(filesOf(null), [])
})

test('the highlight goes away only when the drag leaves the zone', () => {
  const child = {} as Node
  const zone = { contains: (n: Node) => n === child } as unknown as Node
  assert.equal(leftDropZone(zone, child), false)
  assert.equal(leftDropZone(zone, {} as Node), true)
  assert.equal(leftDropZone(zone, null), true)
})

function drag(type: string, types: string[], handled = false) {
  const e = new Event(type, { cancelable: true }) as Event & { dataTransfer: { types: string[]; dropEffect: string } }
  Object.defineProperty(e, 'dataTransfer', { value: { types, dropEffect: 'copy' } })
  if (handled) e.preventDefault()
  return e
}

test('a file dropped outside a drop zone never reaches the browser default', () => {
  const win = new EventTarget()
  const off = guardWindowDrops(win)
  const over = drag('dragover', ['Files'])
  win.dispatchEvent(over)
  assert.equal(over.defaultPrevented, true)
  assert.equal(over.dataTransfer.dropEffect, 'none')
  const drop = drag('drop', ['Files'])
  win.dispatchEvent(drop)
  assert.equal(drop.defaultPrevented, true)
  off()
  const after = drag('drop', ['Files'])
  win.dispatchEvent(after)
  assert.equal(after.defaultPrevented, false)
})

test('the guard leaves drop zones and text drags alone', () => {
  const win = new EventTarget()
  guardWindowDrops(win)
  const handled = drag('dragover', ['Files'], true)
  win.dispatchEvent(handled)
  assert.equal(handled.dataTransfer.dropEffect, 'copy')
  const text = drag('dragover', ['text/plain'])
  win.dispatchEvent(text)
  assert.equal(text.defaultPrevented, false)
})
