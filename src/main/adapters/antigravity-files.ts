import { execFile } from 'node:child_process'

/**
 * agy has no terminal nor a search or listing tool here: it only opens paths it knows. So the
 * first message of a session carries the project's file list, as git sees it (.gitignore applies).
 */

const MAX_FILES = 3000
const MAX_CHARS = 60_000

export function fileListText(files: string[]): string {
  let size = 0
  const kept: string[] = []
  for (const f of files) {
    size += f.length + 1
    if (kept.length >= MAX_FILES || size > MAX_CHARS) break
    kept.push(f)
  }
  if (!kept.length) return ''
  const rest = files.length - kept.length
  const tail = rest ? `\n(lista cortada: mais ${rest} arquivos)` : ''
  return `\n\nVocê não tem busca nem listagem de pastas: abra os arquivos pelo caminho. Arquivos do projeto:\n${kept.join('\n')}${tail}`
}

export function projectFiles(cwd: string): Promise<string[]> {
  // a repository can name a program in core.fsmonitor, which ls-files would run
  const args = ['-C', cwd, '-c', 'core.fsmonitor=false', 'ls-files', '-z', '--cached', '--others', '--exclude-standard']
  return new Promise((resolve) => {
    execFile('git', args, { maxBuffer: 32 << 20, timeout: 4000, windowsHide: true }, (err, out) =>
      resolve(err ? [] : [...new Set(out.split('\0'))].filter(Boolean))
    )
  })
}
