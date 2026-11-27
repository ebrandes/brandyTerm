// Analyzes an origin as the "add plugin" dialog does and prints the review. Installs nothing, runs nothing.
//   node scripts/plugin-add-check.ts https://github.com/owner/repo
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAddSession } from '../src/main/plugin-add/session.ts'
import { asyncGit } from '../src/main/plugin-add/git.ts'

const origin = process.argv[2]
if (!origin) throw new Error('uso: node scripts/plugin-add-check.ts <origem>')
const userData = mkdtempSync(join(tmpdir(), 'plugin-add-check-'))
const session = createAddSession({
  userData,
  home: homedir(),
  git: asyncGit,
  reserved: () => new Set<string>(),
  scan: async () => ({ ok: false, counts: {}, blocked: true, error: 'sem scanner neste script' })
})
try {
  const r = await session.analyze(origin)
  if (!r.ok) {
    console.error(r.erro)
    process.exitCode = 1
  } else console.log(JSON.stringify(r.analysis.review ?? r.analysis.items, null, 2))
} finally {
  session.disposeAll()
  const staging = join(userData, 'plugin-staging')
  console.error(`pastas temporárias restantes: ${readdirSync(staging, { withFileTypes: true }).length}`)
  rmSync(userData, { recursive: true, force: true })
}
