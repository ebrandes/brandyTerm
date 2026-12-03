/**
 * Screenshots of the AGENTES panel in its four states, from a hidden instance on Mac: ready (-ready),
 * not installed (-missing), installing (-installing) and failed (-error). The CLIs, bash, curl and npm
 * are fakes in a temporary HOME and PATH, so the "Rodar" click never reaches a real installer.
 * Usage: npm run build && node scripts/shot-agents.ts [out-prefix.png]
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { electronBinary } from './perf/electron-bin.ts'
import { writeSeed } from './perf/seed-state.ts'
import { connect, sleep } from './shot-page.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(process.argv[2] ?? join(root, 'docs/analise/agents.png'))
const PORT = 9335

if (process.platform === 'win32') throw new Error('só no Mac e no Linux: os programas de mentira são scripts sh')
// the app also looks in these: a real CLI there would be found
for (const dir of ['/opt/homebrew/bin', '/usr/local/bin'])
  for (const name of ['claude', 'codex', 'agy']) if (existsSync(join(dir, name))) throw new Error(`há um ${name} real em ${dir}`)

async function session(installed: boolean, act: (page: Awaited<ReturnType<typeof connect>>) => Promise<void>) {
  const data = mkdtempSync(join(tmpdir(), 'brandy-shot-'))
  const bin = join(data, 'bin')
  mkdirSync(bin)
  mkdirSync(join(data, 'home'))
  mkdirSync(join(data, 'project-0'))
  const fake = (name: string, body: string) => writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 })
  // the installer: some output, a wait long enough to photograph, then a failure
  fake('bash', 'echo "Baixando o instalador (simulado)"; echo "Conferindo o arquivo"; /bin/sleep 8; echo "curl: (6) Could not resolve host: antigravity.google"; exit 1')
  fake('curl', 'exit 6')
  fake('npm', 'exit 1')
  if (installed) {
    // old versions of two: "Atualizar" shows when the published ones can be read; codex stays current
    fake('claude', 'echo "1.0.0 (Claude Code)"')
    fake('codex', 'echo "codex-cli 9.0.0"')
    fake('agy', 'case "$1" in --version) echo 1.0.0;; models) echo gemini-9-neon-high;; *) echo \'{"status":"SUCCESS","num_turns":0}\';; esac')
  }
  writeSeed(join(data, 'brandyterm-state.json'), { projects: 1, threads: 2, messages: 2 })
  rmSync(join(data, 'agents-cache.json'), { force: true })
  const env = { ...process.env }
  // a run started from inside the app must not inherit its switches
  for (const key of Object.keys(env)) if (key.startsWith('BRANDY_') || key.startsWith('ELECTRON_')) delete env[key]
  const child = spawn(electronBinary(root, true), ['.', `--remote-debugging-port=${PORT}`], {
    cwd: root,
    env: { ...env, HOME: join(data, 'home'), PATH: `${bin}:/usr/bin:/bin`, SHELL: '/usr/bin/false', BRANDY_HIDDEN: '1', BRANDY_USER_DATA: data },
    stdio: 'ignore'
  })
  const exited = new Promise((r) => child.on('exit', r))
  try {
    const page = await connect(PORT)
    // the section may start closed
    const head = `[...document.querySelectorAll('.side-section button, button')].find((b) => /^\\s*Agentes/i.test(b.textContent))`
    await page.until(`!!(${head})`).catch(async (e) => {
      await page.capture(out.replace(/\.png$/, '-debug.png'))
      throw e
    })
    if (!(await page.evaluate(`!!document.querySelector('.agent-row')`))) await page.evaluate(`(${head}).click()`)
    await page.until(`!!document.querySelector('.agent-row')`)
    // the capture resizes the page for one frame
    await page.evaluate(`['resize', 'blur'].forEach((n) => addEventListener(n, (e) => e.stopImmediatePropagation(), true))`)
    await sleep(2500)
    await act(page)
    page.close()
  } finally {
    // only ever this process: the user's own app keeps running
    child.kill()
    await exited
    rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  }
}

type Page = Awaited<ReturnType<typeof connect>>
const rows = `[...document.querySelectorAll('.agent-row')]`
const shoot = async (page: Page, state: string) => {
  await sleep(500)
  // each row's text and where its status and button sit
  console.log(state, await page.evaluate(`${rows}.map((r) => { const b = r.querySelector('button'); const n = r.querySelector('.agent-note').getBoundingClientRect(); return r.textContent + ' [nota até ' + Math.round(n.right) + (b ? ', botão ' + Math.round(b.getBoundingClientRect().left) + '-' + Math.round(b.getBoundingClientRect().right) : '') + ']' }).join(' | ')`))
  await page.capture(out.replace(/\.png$/, `-${state}.png`))
}
const click = async (page: Page, target: string) => {
  await page.until(`!!(${target})`)
  await page.evaluate(`(${target}).click()`)
}

await session(true, async (page) => {
  await page.until(`${rows}.filter((r) => r.textContent.includes('pronto')).length === 3`)
  // the published versions come from the network: without it the capture goes on without the buttons
  await page.until(`!!document.querySelector('[aria-label="Atualizar Antigravity"]')`).catch(() => console.log('sem versão publicada: captura sem Atualizar'))
  await shoot(page, 'ready')
})
await session(false, async (page) => {
  await page.until(`${rows}.filter((r) => r.textContent.includes('Instalar')).length === 3`)
  await shoot(page, 'missing')
  await click(page, `document.querySelector('[aria-label="Instalar Antigravity"]')`)
  await page.until(`!!document.querySelector('.agent-command')`)
  await shoot(page, 'confirm')
  await click(page, `document.querySelector('.agent-box .stop-go')`)
  await page.until(`document.querySelector('.agent-log')?.textContent.includes('simulado')`)
  await shoot(page, 'installing')
  await page.until(`!!document.querySelector('.agent-progress .stop-error')`)
  await shoot(page, 'error')
})
