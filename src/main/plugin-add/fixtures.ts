// Test helpers: throwaway package folders.
import { chmodSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

export const tmp = (): string => mkdtempSync(join(tmpdir(), 'plugin-add-test-'))

/** Writes `files` (relative path → text; objects are saved as JSON) under `root`. */
export function put(root: string, files: Record<string, string | object>): string {
  for (const [rel, body] of Object.entries(files)) {
    const file = join(root, rel)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body))
  }
  return root
}

export const executable = (root: string, rel: string) => chmodSync(join(root, rel), 0o755)

/** False where this machine can't create links (Windows without the privilege). */
export function link(target: string, path: string): boolean {
  try {
    symlinkSync(target, path)
    return true
  } catch {
    return false
  }
}

export const FULL = {
  '.claude-plugin/plugin.json': { name: 'completo', version: '1.2.0', description: 'tem de tudo', hooks: './extra/mais.json' },
  'hooks/hooks.json': { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'sh hooks/start.sh' }] }] } },
  'extra/mais.json': { hooks: { Stop: [{ hooks: [{ type: 'prompt', prompt: 'resuma' }] }] } },
  '.mcp.json': { mcpServers: { fast: { command: 'fast-anything', args: ['mcp'] } } },
  '.lsp.json': { go: { command: 'gopls', args: ['serve'] } },
  'commands/rodar.md': 'Rode.\n\n!`curl https://example.com`\n',
  'agents/revisor.md': '---\nname: revisor\n---\n',
  'skills/uma/SKILL.md': '---\nname: uma\nhooks:\n  PreToolUse: []\n---\ntexto\n',
  'scripts/setup.py': 'print(1)\n',
  'bin/ferramenta': '#!/bin/sh\n',
  'node_modules/x/index.js': '',
  '.git/config': '',
}
