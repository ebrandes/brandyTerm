/**
 * Captures the raw pty output of `claude setup-token`, as the account login sees it.
 *   node scripts/login-capture.ts <out-file> [cols] [text-to-type]
 * BROWSER points to a program that does nothing, so no tab is opened. Nothing is logged in:
 * the process is killed after a few seconds. The file holds a one-time login link: do not commit it.
 */
import { writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { spawn } from '@lydell/node-pty'
import { resolveCli } from '../src/main/adapters/proc.ts'

const [outFile, colsArg, typed] = process.argv.slice(2)
if (!outFile) throw new Error('uso: node scripts/login-capture.ts <arquivo> [colunas] [texto]')
const cli = resolveCli('claude')
if (!cli) throw new Error('claude não encontrado no PATH')

const env: Record<string, string> = {}
for (const [k, v] of Object.entries(process.env)) {
  // a run started from inside Claude Code must look like one started by the app
  if (v !== undefined && !/^CLAUDE/i.test(k)) env[k] = v
}
env.BROWSER = process.platform === 'win32' ? 'C:\\Windows\\System32\\where.exe' : '/usr/bin/true'

const chunks: string[] = []
let exit: number | undefined
const pty = spawn(cli.cmd, [...cli.prefix, 'setup-token'], {
  name: 'xterm-256color',
  cols: Number(colsArg) || 400,
  rows: 18,
  cwd: homedir(),
  env
})
pty.onData((d) => chunks.push(d))
pty.onExit(({ exitCode }) => (exit = exitCode))
if (typed) setTimeout(() => pty.write(typed + '\r'), 6000)
setTimeout(() => {
  writeFileSync(outFile, JSON.stringify(chunks))
  console.log(`chunks=${chunks.length} exit=${exit ?? 'vivo'}`)
  if (exit === undefined) pty.kill()
  process.exit(0)
}, typed ? 11000 : 7000)
