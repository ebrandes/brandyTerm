import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { viewAccess } from './view-access.ts'
import { ViewGrants } from './view-grants.ts'
import { DOT_FOLDER, SYSTEM_FOLDER, UNSHOWN_TYPE } from './view-refusal.ts'
import { VIEW_CHUNK, type ViewFile, type ViewRoot } from '../../shared/remote/view.ts'
import type { Project } from '../../shared/types.ts'

/** a folder link that needs no privilege on Windows */
const link = (target: string, at: string) => symlinkSync(target, at, 'junction')

function setup() {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'va-')))
  const home = join(base, 'home')
  const at = (p: string) => join(home, ...p.split('/'))
  const put = (p: string, text = 'x') => { mkdirSync(join(at(p), '..'), { recursive: true }); writeFileSync(at(p), text) }
  put('proj/out/video.mp4', '0123456789')
  put('proj/.env')
  put('proj/secret/hidden.png')
  put('hidden/h.png')
  put('films/grimly/index.html', '<script src="dist/previa.js"></script>')
  put('films/grimly/dist/previa.js', 'ok')
  put('films/outro/o.png')
  put('films/solto.png')
  put('.ssh/config', 'key')
  put('notas/Vivo/v.png')
  put('AppData/Local/x.png')
  put('Library/x.png')
  mkdirSync(join(base, 'userdata'))
  const projects = [
    { id: 'p1', path: at('proj') },
    { id: 'hid', path: at('hidden'), remoteHidden: true },
    { id: 'hidsub', path: at('proj/secret'), remoteHidden: true },
    { id: 'demo', path: at('films'), demo: true }
  ] as unknown as Project[]
  const grants = new ViewGrants(join(base, 'store'))
  const v = viewAccess({ projects: () => projects, grants, userData: () => join(base, 'userdata'), home: () => home })
  return { base, home, at, put, projects, grants, v }
}

const found = (r: unknown): ViewFile => {
  assert.ok(r && typeof r === 'object' && 'root' in r, JSON.stringify(r))
  return r as ViewFile
}
const chunk = (root: unknown, rel: unknown, start: unknown = 0, len: unknown = 100) => ({ root: root as ViewRoot, rel, start, len })

test('a file of a visible project is located and read by ranges without any grant', async () => {
  const { at, v } = setup()
  const f = found(v.locate('devA', { path: at('proj/out/video.mp4') }))
  assert.deepEqual(f, { root: { projectId: 'p1' }, rel: 'out/video.mp4', size: 10, mime: 'video/mp4', kind: 'video' })
  const r = await v.read('devA', chunk(f.root, f.rel, 3, 4))
  assert.equal(Buffer.from(r.data).toString(), '3456')
  assert.equal(r.size, 10)
  const tail = await v.read('devA', chunk(f.root, f.rel, 8, 100))
  assert.equal(Buffer.from(tail.data).toString(), '89')
})

test('a folder that was not granted: locate asks, nothing is looked at, read is refused', async () => {
  const { at, v } = setup()
  assert.deepEqual(v.locate('devA', { path: at('films/grimly/index.html') }), { needsGrant: at('films/grimly') })
  // the same answer for a file that does not exist: no way to probe the disk
  assert.deepEqual(v.locate('devA', { path: at('films/grimly/nao-existe.png') }), { needsGrant: at('films/grimly') })
  await assert.rejects(v.read('devA', chunk({ grantId: 'inventado' }, 'index.html')), /não liberada/)
  assert.throws(() => v.stat('devA', { root: { projectId: 'demo' }, rel: 'solto.png' }), /não disponível/)
})

test('a grant covers the folder and its subfolders, for that device only, until revoked', async () => {
  const { at, v, grants } = setup()
  const { grantId } = v.grant('devA', { path: at('films/grimly') })
  const page = found(v.locate('devA', { path: at('films/grimly/index.html') }))
  assert.deepEqual([page.root, page.rel, page.kind, page.mime], [{ grantId }, 'index.html', 'page', 'text/html'])
  const js = await v.read('devA', chunk({ grantId }, 'dist/previa.js'))
  assert.equal(Buffer.from(js.data).toString(), 'ok')
  assert.equal(js.mime, 'text/javascript')
  assert.ok('needsGrant' in v.locate('devA', { path: at('films/outro/o.png') }))
  assert.ok('needsGrant' in v.locate('devB', { path: at('films/grimly/index.html') }))
  await assert.rejects(v.read('devB', chunk({ grantId }, 'index.html')), /não liberada/)
  grants.revoke(grantId)
  await assert.rejects(v.read('devA', chunk({ grantId }, 'index.html')), /não liberada/)
  assert.ok('needsGrant' in v.locate('devA', { path: at('films/grimly/index.html') }))
})

test('path traversal is refused in every spelling', async () => {
  const { at, v } = setup()
  const root = { grantId: v.grant('devA', { path: at('films/grimly') }).grantId }
  const bad = [
    '../outro/o.png', '..\\outro\\o.png', 'dist/../../outro/o.png', '..', '.', at('films/solto.png'),
    '/etc/hosts', '\\windows\\win.ini', 'C:\\Windows\\win.ini', 'C:win.ini', '\\\\server\\share\\a.png', 'index.html\0.png', ''
  ]
  if (process.platform === 'win32') bad.push('index.html:oculto.png')
  for (const rel of bad) await assert.rejects(v.read('devA', chunk(root, rel)), /não permitida/, JSON.stringify(rel))
  // percent-encoding is never decoded here: it is just a name that does not exist
  await assert.rejects(v.read('devA', chunk(root, '%2e%2e%2foutro%2fo.png')), /não encontrado/)
  for (const rel of [null, 7, ['index.html']]) await assert.rejects(v.read('devA', chunk(root, rel)), /não permitida/)
  for (const r of [null, {}, { grantId: 1 }, { projectId: 'p1', grantId: 'x' }]) {
    await assert.rejects(v.read('devA', chunk(r, 'index.html')), /não permitida/)
  }
})

test('a link that leaves the granted folder reads as missing', async () => {
  const { at, v } = setup()
  link(at('films/outro'), at('films/grimly/fora'))
  const root = { grantId: v.grant('devA', { path: at('films/grimly') }).grantId }
  await assert.rejects(v.read('devA', chunk(root, 'fora/o.png')), /não encontrado/)
  assert.throws(() => v.locate('devA', { path: at('films/grimly/fora/o.png') }), /não encontrado/)
})

test('read: only safe ranges of at most one chunk', async () => {
  const { v } = setup()
  const root = { projectId: 'p1' }
  for (const [start, len] of [[-1, 1], [0, 0], [0, VIEW_CHUNK + 1], [0.5, 1], [0, 1.5], ['0', 1], [Number.MAX_VALUE, 1]]) {
    await assert.rejects(v.read('devA', chunk(root, 'out/video.mp4', start, len)), /Pedido inválido/, `${start},${len}`)
  }
})

test('grant refuses the disk root, home and above, dot folders, Vivo, app data and hidden projects', () => {
  const { base, home, at, v, grants } = setup()
  const refused = [
    sep === '\\' ? home.slice(0, 3) : '/', home, base, at('.ssh'), at('notas/Vivo'), at('notas'),
    join(base, 'userdata'), at('hidden'), at('proj/secret'), at('AppData'), at('AppData/Local'), at('Library'),
    // contains a hidden project
    at('proj')
  ]
  for (const path of refused) assert.throws(() => v.grant('devA', { path }), /não permitida|não disponível/, path)
  assert.throws(() => v.grant('devA', { path: at('films/solto.png') }), /Não é uma pasta/)
  assert.throws(() => v.grant('devA', { path: 'films' }), /não permitida/)
  assert.throws(() => v.grant('devA', { path: '\\\\server\\share' }), /não permitida/)
  assert.deepEqual(grants.list(), [])
})

test('grant refuses a link into a forbidden folder', () => {
  const { at, v } = setup()
  link(at('.ssh'), at('films/chaves'))
  link(at('notas/Vivo'), at('films/v'))
  assert.throws(() => v.grant('devA', { path: at('films/chaves') }), /não permitida/)
  assert.throws(() => v.grant('devA', { path: at('films/v') }), /não permitida|não disponível/)
})

test('inside a granted folder, dot files and links into Vivo stay out of reach', async () => {
  const { at, v, put } = setup()
  put('films/grimly/.env', 'segredo')
  const root = { grantId: v.grant('devA', { path: at('films/grimly') }).grantId }
  await assert.rejects(v.read('devA', chunk(root, '.env')), /não permitida/)
  link(at('notas/Vivo'), at('films/grimly/atalho'))
  await assert.rejects(v.read('devA', chunk(root, 'atalho/v.png')), /não encontrado/)
})

test('a hidden project inside a visible one is refused on every read', async () => {
  const { at, v } = setup()
  await assert.rejects(v.read('devA', chunk({ projectId: 'p1' }, 'secret/hidden.png')), /não disponível/)
  assert.throws(() => v.locate('devA', { path: at('proj/secret/hidden.png') }), /não disponível/)
  await assert.rejects(v.read('devA', chunk({ projectId: 'hid' }, 'h.png')), /não disponível/)
  await assert.rejects(v.read('devA', chunk({ projectId: 'p1' }, '.env')), /não permitida/)
  assert.throws(() => v.locate('devA', { path: at('.ssh/config') }), /não permitida/)
})

test('hiding a project inside a granted folder takes effect at once', async () => {
  const { at, v, projects } = setup()
  const root = { grantId: v.grant('devA', { path: at('films') }).grantId }
  await v.read('devA', chunk(root, 'outro/o.png'))
  projects.push({ id: 'late', path: at('films/outro'), remoteHidden: true } as unknown as Project)
  await assert.rejects(v.read('devA', chunk(root, 'outro/o.png')), /não disponível/)
})

test('another folder put where the granted one was is not covered', async () => {
  const { at, v, put } = setup()
  const root = { grantId: v.grant('devA', { path: at('films/grimly') }).grantId }
  renameSync(at('films/grimly'), at('films/antigo'))
  put('films/grimly/index.html', 'outra')
  await assert.rejects(v.read('devA', chunk(root, 'index.html')), /não liberada/)
})

test('a grant confirmed through a link is found again by the same path', () => {
  const { at, v } = setup()
  link(at('films/grimly'), at('atalho'))
  v.grant('devA', { path: at('atalho') })
  assert.equal(found(v.locate('devA', { path: at('atalho/index.html') })).rel, 'index.html')
  assert.equal(found(v.locate('devA', { path: at('films/grimly/index.html') })).rel, 'index.html')
})

test('resolveMany: project files are confirmed; outside paths are offered without touching the disk', () => {
  const { at, v } = setup()
  const r = v.resolveMany('devA', {
    projectId: 'p1',
    paths: [
      'out/video.mp4', 'out/nao.mp4', at('films/grimly/index.html'), at('films/nada/nada.mp4'),
      at('films/grimly/dist/previa.js'), at('.ssh/foto.png'), '../films/solto.png', 'secret/hidden.png', 7
    ]
  })
  assert.deepEqual(r.map(x => x && [x.path, !!x.remote?.needsGrant, x.canOpen, x.remote?.blocked ?? null]), [
    [at('proj/out/video.mp4'), false, false, null], null,
    [at('films/grimly/index.html'), true, false, null], [at('films/nada/nada.mp4'), true, false, null],
    [at('films/grimly/dist/previa.js'), false, false, UNSHOWN_TYPE], [at('.ssh/foto.png'), false, false, DOT_FOLDER],
    null, null, null
  ])
  assert.deepEqual(v.resolveMany('devA', { projectId: 'hid', paths: ['h.png'] }), [null])
  assert.deepEqual(v.resolveMany('devA', { projectId: 'p1', paths: 'x' }), [])
})

test('resolveMany: a path never sent says why, from its text alone, and is never offered for a grant', () => {
  const { at, v } = setup()
  const r = v.resolveMany('devA', {
    projectId: 'p1',
    paths: [
      at('AppData/Local/Temp/tasks/b.output'), at('AppData/Local/x.png'), at('Library/nada/y.mp4'),
      'out/.cache/z.png', 'notes/plan.md', '.env', 'plan.md', at('films/sem-arquivo.output')
    ]
  })
  assert.deepEqual(r.map(x => x && [x.remote?.blocked ?? null, !!x.remote?.needsGrant]), [
    [SYSTEM_FOLDER, false], [SYSTEM_FOLDER, false], [SYSTEM_FOLDER, false],
    [DOT_FOLDER, false], [UNSHOWN_TYPE, false],
    // a lone name is not unmistakably a path: no reason, no mark
    null, null,
    [UNSHOWN_TYPE, false]
  ])
})

test('resolveMany: a project inside a dot folder still resolves its files', () => {
  const { at, put, projects, grants, base, home } = setup()
  put('.work/app/out/a.png')
  const v = viewAccess({
    projects: () => [...projects, { id: 'dot', path: at('.work/app') } as unknown as Project], grants,
    userData: () => join(base, 'userdata'), home: () => home
  })
  const [hit] = v.resolveMany('devA', { projectId: 'dot', paths: ['out/a.png'] })
  assert.equal(hit?.remote?.blocked, undefined)
  assert.equal(hit?.path, at('.work/app/out/a.png'))
})

test('resolveMany: a relative path also starts at a folder cited before, inside what is allowed', () => {
  const { at, v } = setup()
  v.grant('devA', { path: at('films') })
  const r = v.resolveMany('devA', { projectId: 'p1', paths: [at('films/grimly/index.html'), 'dist/previa.js', 'index.html'] })
  assert.equal(r[0]?.remote?.needsGrant, undefined)
  assert.equal(r[2]?.path, at('films/grimly/index.html'))
})

test('nothing is served while the app cannot tell where Vivo is', async () => {
  const { home, at, base } = setup()
  const v = viewAccess({
    projects: () => [{ id: 'p1', path: at('proj') } as unknown as Project], grants: new ViewGrants(join(base, 's2')),
    userData: () => join(base, 'userdata'), home: () => home, vivoLost: () => true
  })
  await assert.rejects(v.read('devA', chunk({ projectId: 'p1' }, 'out/video.mp4')), /não disponível/)
  assert.throws(() => v.grant('devA', { path: at('films') }), /não disponível/)
})
