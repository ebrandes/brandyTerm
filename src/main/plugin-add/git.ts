import { spawn } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

type GitReply = { code: number; out: string }
export type StageGit = (args: string[], cwd: string) => GitReply | Promise<GitReply>

/** Real git without blocking the app: never asks for a password, gives up after two minutes. */
export const asyncGit: StageGit = (args, cwd) =>
  new Promise((done) => {
    const child = spawn('git', args, { cwd, windowsHide: true, timeout: 120_000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (out += d))
    child.on('error', (err) => done({ code: 1, out: err.message }))
    child.on('close', (code) => done({ code: code ?? 1, out: out.trim() }))
  })

// nothing of the downloaded repository may run: no hooks, no submodules, no transport that runs a command
const SAFE = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'core.longpaths=true',
  '-c', 'protocol.ext.allow=never', '-c', 'protocol.file.allow=never']

/** Downloads one commit of `url` into `dir` and drops its `.git`; answers the commit. */
export async function download(git: StageGit, url: string, ref: string, dir: string): Promise<string> {
  mkdirSync(dir, { recursive: true })
  const run = async (...args: string[]) => {
    const r = await git([...SAFE, ...args], dir)
    if (r.code !== 0) throw new Error(`Não deu para baixar ${url}: ${r.out.split('\n').pop() || 'git falhou'}`)
    return r.out
  }
  await run('init', '-q')
  await run('remote', 'add', 'origin', url)
  await run('fetch', '-q', '--depth', '1', '--no-recurse-submodules', 'origin', ref)
  await run('checkout', '-q', 'FETCH_HEAD')
  const commit = (await run('rev-parse', 'HEAD')).trim()
  rmSync(join(dir, '.git'), { recursive: true, force: true })
  return commit
}
