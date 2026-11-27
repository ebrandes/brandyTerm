// Paths named in chat messages: existence, opening and revealing, all checked in file-links.ts.
import { shell } from 'electron'
import { checkOpen, existingPath, resolvePaths } from './file-links.ts'
import { registry } from './rpc/registry.ts'
import { ruleOf } from './rpc/channels.ts'

export function registerFileLinksIpc(rootOf: (projectId: string) => string | null | undefined): void {
  registry.add('files:resolve', (a: { projectId: string; paths: string[] }) => {
    const root = rootOf(String(a?.projectId))
    const paths: unknown[] = Array.isArray(a?.paths) ? a.paths : []
    return root ? resolvePaths(root, paths) : paths.map(() => null)
  }, ruleOf('files:resolve'))
  registry.add('files:open', async (path: unknown) => {
    const verdict = checkOpen(path)
    if (!verdict.ok) return verdict
    const error = await shell.openPath(verdict.path)
    return error ? { ok: false, error } : { ok: true }
  }, ruleOf('files:open'))
  registry.add('files:reveal', (path: unknown) => {
    const found = existingPath(path)
    if (!found) return { ok: false, error: 'O arquivo não existe mais.' }
    shell.showItemInFolder(found)
    return { ok: true }
  }, ruleOf('files:reveal'))
}
