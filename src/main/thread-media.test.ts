import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MAX_CITED, MAX_IMAGES, MAX_IMAGE_BYTES, addCited, addImage, addScanned, configureThreadMedia, resolveCited, stepOf } from './thread-media.ts'
import { servedFile } from './artifact-read.ts'
import type { Project, Thread } from '../shared/types.ts'

const AT = '2026-12-01T10:00:00.000Z'

function fixture() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'brandy-tm-')))
  const root = join(base, 'proj')
  const away = join(base, 'away')
  const data = join(base, 'userData')
  for (const dir of [join(root, 'out'), join(root, 'node_modules', 'x'), away, join(data, 'attachments')]) mkdirSync(dir, { recursive: true })
  const put = (path: string, body = 'x') => (writeFileSync(path, body), path)
  configureThreadMedia(data)
  const t = { id: 't1', todos: [], steps: [], messages: [] } as unknown as Thread
  const p = { id: 'proj', path: root } as Project
  return { base, root, away, data, put, t, p }
}

/** false where the system does not let this user create links (Windows without the privilege) */
function link(target: string, path: string, type?: 'junction'): boolean {
  try {
    symlinkSync(target, path, type)
    return true
  } catch (e) {
    if (process.platform !== 'win32') throw e
    return false
  }
}

test('stepOf names the step in progress without the lap number', () => {
  const t = (todos: unknown[]) => ({ todos }) as Thread
  assert.equal(stepOf(t([{ text: 'a', status: 'completed' }, { text: 'Gerar amostras (volta 2/3)', status: 'in_progress' }])), 'Gerar amostras')
  assert.equal(stepOf(t([{ text: 'Gerando amostras', key: 'Gerar amostras', status: 'in_progress' }])), 'Gerar amostras')
  assert.equal(stepOf(t([{ text: 'a', status: 'pending' }])), undefined)
})

test('cited media outside the project is listed once and served by id only', () => {
  const { root, away, put, t } = fixture()
  const mp3 = put(join(away, 'voz a.mp3'))
  // older than the citation: naming it again is not a rewrite
  utimesSync(mp3, new Date(Date.parse(AT) - 60_000), new Date(Date.parse(AT) - 60_000))
  assert.equal(addCited(t, root, mp3, AT), true)
  assert.equal(addCited(t, root, mp3, AT), false)
  assert.equal(t.cited!.length, 1)
  const [c] = t.cited!
  assert.deepEqual({ path: c.path, name: c.name, kind: c.kind }, { path: mp3, name: 'voz a.mp3', kind: 'audio' })
  assert.equal(resolveCited('proj', t, c.id), mp3)
  assert.equal(resolveCited('proj', t, 'outro-id'), null)
  assert.equal(resolveCited('proj', undefined, c.id), null)
  const serve = (url: string) => servedFile(url, () => root, (pid, tid, id) => resolveCited(pid, tid === t.id ? t : undefined, id))
  assert.equal(serve(`brandy-art://m/proj/t1/${c.id}?thumb=160&v=1`), mp3)
  assert.equal(serve(`brandy-art://m/proj/other/${c.id}`), null)
  assert.equal(serve(`brandy-art://m/proj/t1/${encodeURIComponent(mp3)}`), null)
  assert.equal(serve(`brandy-art://p/proj/..%2Faway%2Fvoz%20a.mp3`), null)
  rmSync(mp3)
  assert.equal(resolveCited('proj', t, c.id), null)
})

test('only media files are listed: no text, programs, network shares or app data', () => {
  const { root, away, data, put, t } = fixture()
  for (const name of ['notes.txt', 'tool.exe', 'key.pem']) assert.equal(addCited(t, root, put(join(away, name)), AT), false)
  assert.equal(addCited(t, root, '\\\\servidor\\pasta\\x.png', AT), false)
  assert.equal(addCited(t, root, '//servidor/pasta/x.png', AT), false)
  assert.equal(addCited(t, root, put(join(data, 'attachments', 'secret.png')), AT), false)
  assert.equal(addCited(t, root, join(away, 'nao-existe.png'), AT), false)
  mkdirSync(join(away, 'pasta.png'))
  assert.equal(addCited(t, root, join(away, 'pasta.png'), AT), false)
  assert.equal(t.cited, undefined)
  assert.equal(t.files, undefined)
})

test('nothing outside the project is listed or served while the app data folder is unknown', () => {
  const { root, away, put, t } = fixture()
  const png = put(join(away, 'a.png'))
  assert.equal(addCited(t, root, png, AT), true)
  configureThreadMedia(null)
  assert.equal(resolveCited('proj', t, t.cited![0].id), null)
  assert.equal(addCited(t, root, put(join(away, 'b.png')), AT), false)
})

test('a link to something that is not media is refused', () => {
  const { root, away, put, t } = fixture()
  if (!link(put(join(away, 'segredo.txt')), join(away, 'capa.png'))) return
  assert.equal(addCited(t, root, join(away, 'capa.png'), AT), false)
})

test('a folder swapped for a link after the citation leads nowhere', () => {
  const { root, away, base, put, t } = fixture()
  const dir = join(away, 'amostras')
  const other = join(base, 'other')
  mkdirSync(dir)
  mkdirSync(other)
  put(join(other, 'a.png'))
  assert.equal(addCited(t, root, put(join(dir, 'a.png')), AT), true)
  rmSync(dir, { recursive: true })
  // junctions need no privilege on Windows
  if (!link(other, dir, process.platform === 'win32' ? 'junction' : undefined)) return
  assert.equal(resolveCited('proj', t, t.cited![0].id), null)
})

test('media of the project folder joins the files with its step, and comes back only when rewritten', () => {
  const { root, put, t } = fixture()
  t.todos = [{ text: 'Gerar amostras', status: 'in_progress' }]
  const wav = put(join(root, 'out', 'a.wav'))
  const written = new Date(Date.parse(AT) - 60_000)
  utimesSync(wav, written, written)
  assert.equal(addCited(t, root, 'out/a.wav', AT), true)
  assert.deepEqual(t.files, [{ path: 'out/a.wav', op: 'write', at: AT, step: 'Gerar amostras' }])
  assert.equal(addCited(t, root, wav, '2026-12-01T10:05:00.000Z'), false)
  assert.equal(addScanned(t, root, [wav], '2026-12-01T10:05:00.000Z', 'Outra'), false)
  const again = new Date(Date.parse(AT) + 60_000)
  utimesSync(wav, again, again)
  assert.equal(addScanned(t, root, [wav], '2026-12-01T10:05:00.000Z', 'Outra'), true)
  assert.equal(t.files!.length, 1)
  assert.equal(t.cited, undefined)
  assert.equal(addScanned(t, root, [put(join(root, 'node_modules', 'x', 'demo.png'))], AT), false)
})

test('what a command prints only counts when the file changed during the run', () => {
  const { root, away, put, t } = fixture()
  const since = Date.now()
  const old = put(join(away, 'velho.png'))
  const before = new Date(since - 60_000)
  utimesSync(old, before, before)
  assert.equal(addCited(t, root, old, AT, since), false)
  assert.equal(addCited(t, root, put(join(away, 'novo.png')), AT, since), true)
  // the thread naming it in a message is enough
  assert.equal(addCited(t, root, old, AT), true)
})

test('tool images are saved, deduplicated, limited and deleted when they drop out', () => {
  const { data, t, p } = fixture()
  const image = (n: number) => Buffer.from(`png ${n}`).toString('base64')
  assert.equal(addImage(p, t, 'image/svg+xml', image(0), AT), false)
  assert.equal(addImage(p, t, 'image/png', Buffer.alloc(MAX_IMAGE_BYTES + 1).toString('base64'), AT), false)
  assert.equal(addImage(p, t, 'image/png', image(1), AT), true)
  assert.equal(addImage(p, t, 'image/png', image(1), AT), false)
  const first = t.cited![0]
  assert.ok(first.path.startsWith(join(data, 'attachments')))
  assert.equal(first.name, 'imagem de ferramenta 1.png')
  assert.equal(resolveCited(p.id, t, first.id), first.path)
  // another thread's saved image is app data like any other
  assert.equal(resolveCited(p.id, { ...t, id: 't2' }, first.id), null)
  for (let n = 2; n <= MAX_IMAGES + 1; n++) addImage(p, t, 'image/png', image(n), AT)
  assert.equal(t.cited!.length, MAX_IMAGES)
  assert.equal(existsSync(first.path), false)
})

test('the outside list keeps the newest ones and never deletes a file it did not save', () => {
  const { root, away, put, t } = fixture()
  const paths = Array.from({ length: MAX_CITED + 2 }, (_, i) => put(join(away, `${i}.png`)))
  for (const path of paths) addCited(t, root, path, AT)
  assert.equal(t.cited!.length, MAX_CITED)
  assert.equal(t.cited![0].path, paths[2])
  assert.ok(paths.every((path) => existsSync(path)))
})
