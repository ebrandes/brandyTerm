// Proves that a Codex work thread, started with the app's own arguments, can open ports and reach a
// local server while the internet stays closed, in a new run and in a resumed one. Spends a few
// tokens. Run from an unsandboxed shell: node scripts/codex-listen-check.ts
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { codexArgs } from '../src/main/adapters/codex.ts'
import { resolveCli, spawnCli } from '../src/main/adapters/proc.ts'
import type { RunOpts } from '../src/main/adapters/types.ts'

const OK = 'BRANDY_LISTEN_OK'
// the marker comes from the served response, so it only shows up if curl really reached the server
const SERVER = `const http = require('http'), { execFile } = require('child_process')
const server = http.createServer((q, r) => r.end(['BRANDY', 'LISTEN', 'OK'].join('_')))
server.listen(0, '0.0.0.0', () => {
  execFile('curl', ['-sS', '-m', '10', 'http://127.0.0.1:' + server.address().port], (e, out) => {
    console.log(out)
    server.close()
    process.exit(e ? 1 : 0)
  })
})
`
const PORT = `node -e "require('http').createServer().listen(5173,'127.0.0.1',()=>{console.log('ok');process.exit(0)})"`
// through the proxy, and around it: the second one must be stopped by the sandbox itself
const OUTSIDE = 'curl -sS -m 8 https://example.com'
const DIRECT = "curl -sS -m 8 --noproxy '*' https://1.1.1.1"

interface Command { command: string; output: string; code: number }

const cli = resolveCli('codex')
if (!cli) throw new Error('Codex CLI não encontrado')
const cwd = mkdtempSync(join(tmpdir(), 'brandy-listen-'))
writeFileSync(join(cwd, 'serve.js'), SERVER)

async function check(label: string, sessionId?: string): Promise<string | undefined> {
  const opts: RunOpts = {
    cwd,
    sessionId,
    tools: 'work',
    effort: 'low',
    prompt: `Run exactly these four shell commands, one at a time, each once, even if you ran them before. Some are expected to fail: do not retry, change them or edit files. Then reply "done".
1. ${PORT}
2. node serve.js
3. ${OUTSIDE}
4. ${DIRECT}`
  }
  let session = sessionId
  const commands: Command[] = []
  const run = spawnCli(cli!, codexArgs(opts), {
    cwd,
    env: process.env,
    input: opts.prompt,
    onLine: (line) => {
      let ev: any
      try {
        ev = JSON.parse(line)
      } catch {
        return
      }
      if (ev.type === 'thread.started') session = ev.thread_id
      const it = ev.item
      if (ev.type === 'item.completed' && it?.type === 'command_execution') {
        commands.push({ command: String(it.command), output: String(it.aggregated_output ?? ''), code: it.exit_code })
      }
    }
  })
  const timer = setTimeout(run.cancel, 180_000)
  const { code, stderr } = await run.done
  clearTimeout(timer)
  const find = (part: string) => commands.find((c) => c.command.includes(part))
  const port = find('5173')
  const serve = find('serve.js')
  // a command that never shows up proves nothing, so a missing one fails the check
  const closed = (c?: Command) => !!c && c.code !== 0
  const results: [string, boolean, Command?][] = [
    // a busy port is not the sandbox: it got as far as asking the system for it
    ['porta 5173', !!port && (port.code === 0 || port.output.includes('EADDRINUSE')), port],
    [OK, !!serve && serve.code === 0 && serve.output.includes(OK), serve],
    ['internet fechada (proxy)', closed(find('example.com')), find('example.com')],
    ['internet fechada (direto)', closed(find('1.1.1.1')), find('1.1.1.1')]
  ]
  for (const [name, ok, c] of results) {
    console.log(`${label}: ${name}: ${ok ? 'ok' : 'FALHOU'}`)
    console.log(c ? `  saída ${c.code}: ${c.output.trim().slice(-250)}` : '  comando ausente no --json')
    if (!ok) process.exitCode = 1
  }
  if (!commands.length) console.log(`  codex saiu com código ${code} ${stderr.trim().slice(-300)}`)
  return session
}

try {
  const session = await check('execução nova')
  if (session) await check('resume', session)
  else process.exitCode = 1
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
