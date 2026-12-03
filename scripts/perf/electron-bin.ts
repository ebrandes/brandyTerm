/**
 * Which Electron to start. On macOS, app.dock.hide() only runs after the process has already registered
 * with the Dock, so the icon blinks: a hidden run starts a copy of Electron.app declared as an agent app
 * (LSUIElement). The copy is made once per Electron version; the original is never touched.
 * Run directly, prints the hidden binary: node scripts/perf/electron-bin.ts
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export function electronBinary(root: string, hidden: boolean): string {
  const require = createRequire(join(root, 'package.json'))
  const binary = require('electron') as unknown as string
  if (!hidden || process.platform !== 'darwin') return binary
  const bundle = resolve(binary, '../../..')
  const manifest = require.resolve('electron/package.json')
  const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as { version: string }
  const cache = join(dirname(manifest), '../.cache/brandy-hidden-electron', version)
  const copy = join(cache, 'Electron.app')
  if (!existsSync(copy)) {
    mkdirSync(cache, { recursive: true })
    // built aside and renamed: an interrupted copy is never used
    const draft = mkdtempSync(join(cache, 'draft-'))
    const app = join(draft, 'Electron.app')
    // -c clones on APFS: no extra disk space
    execFileSync('cp', ['-Rc', bundle, app])
    execFileSync('plutil', ['-replace', 'LSUIElement', '-bool', 'true', join(app, 'Contents/Info.plist')])
    execFileSync('codesign', ['--force', '--sign', '-', app], { stdio: 'ignore' })
    renameSync(app, copy)
    rmSync(draft, { recursive: true, force: true })
  }
  return join(copy, relative(bundle, binary))
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(electronBinary(join(dirname(fileURLToPath(import.meta.url)), '../..'), true))
}
