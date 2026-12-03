/**
 * Screenshots of the model selector, from a hidden instance with synthetic data: the closed chip
 * (out.png), the coordinator's window with Antigravity chosen (-coordinator.png) and a thread's,
 * with its agent locked (-thread.png). Sends nothing: no agent runs.
 * Usage: npm run build && node scripts/shot-model-picker.ts [out.png]
 */
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { electronBinary } from './perf/electron-bin.ts'
import { writeSeed } from './perf/seed-state.ts'
import { connect, sleep } from './shot-page.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(process.argv[2] ?? join(root, 'docs/analise/model-picker.png'))
const PORT = 9334

const data = mkdtempSync(join(tmpdir(), 'brandy-shot-'))
writeSeed(join(data, 'brandyterm-state.json'), { projects: 1, threads: 3, messages: 4 })
mkdirSync(join(data, 'project-0'), { recursive: true })
const agents = ['claude', 'codex', 'antigravity'].map((id) => ({
  id, name: id, installed: true, note: 'sintético',
  ...(id === 'antigravity' ? { picks: [{ family: 'neon', id: 'gemini-4-neon', efforts: ['low', 'medium', 'high', 'xhigh'] }] } : {})
}))
writeFileSync(join(data, 'agents-cache.json'), JSON.stringify(agents), 'utf8')

const env = { ...process.env }
// a run started from inside the app must not inherit its switches
for (const key of Object.keys(env)) if (key.startsWith('BRANDY_') || key.startsWith('ELECTRON_')) delete env[key]
const child = spawn(electronBinary(root, true), ['.', `--remote-debugging-port=${PORT}`], {
  cwd: root, env: { ...env, BRANDY_HIDDEN: '1', BRANDY_USER_DATA: data }, stdio: 'ignore'
})
const exited = new Promise((r) => child.on('exit', r))
try {
  const page = await connect(PORT)
  const chip = `document.querySelector('.model-chip')`
  const option = (name: string) => `[...document.querySelectorAll('.model-group button')].find((b) => b.textContent === '${name}')`
  const click = async (target: string) => {
    await page.until(`!!(${target})`)
    await page.evaluate(`(${target}).click()`)
    await sleep(300)
  }
  const report = async () => console.log(await page.evaluate(`${chip}.textContent + ' | ' + [...document.querySelectorAll('.model-group button')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '') + (b.disabled ? ' (desligado)' : '')).join(', ')`))
  const shoot = async (file: string) => {
    await sleep(800)
    await report()
    await page.capture(file)
  }
  await page.until(`!!${chip}`)
  // the capture resizes the page for one frame
  await page.evaluate(`['resize', 'blur'].forEach((n) => addEventListener(n, (e) => e.stopImmediatePropagation(), true))`)
  await sleep(2500)
  await shoot(out)
  await click(chip)
  await click(option('Antigravity'))
  await shoot(out.replace(/\.png$/, '-coordinator.png'))
  await click(chip)
  await click(`[...document.querySelectorAll('button, [role=button]')].find((b) => b.textContent.includes('Thread longa'))`)
  await page.until(`!!document.querySelector('.chat-header .back')`)
  await click(chip)
  await shoot(out.replace(/\.png$/, '-thread.png'))
  // back on the coordinator, the choice is still there
  await click(`document.querySelector('.chat-header .back')`)
  console.log('coordenador depois de voltar:', await page.evaluate(`${chip}.textContent + ' | guardado: ' + localStorage.getItem('brandy:model-choice:seed-p0')`))
  page.close()
} finally {
  // only ever this process: the user's own app keeps running
  child.kill()
  await exited
  rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
