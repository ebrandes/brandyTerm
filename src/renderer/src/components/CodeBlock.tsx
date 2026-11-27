import type { ReactNode } from 'react'
import { Play } from 'lucide-react'
import { runInTerminal } from '../terminals'
import { CodeFrame, readPre } from './CodeView'
import { MermaidBlock } from './MermaidBlock'

const SHELL = new Set(['bash', 'sh', 'zsh', 'shell', 'console', 'terminal', 'powershell', 'ps1', 'cmd'])
const PROMPT = /^\s*\$\s+/
const PROMPT_START = /^\s*\$\s/

/** `$ cmd` prompts are dropped so the command runs as typed. */
function commandOf(code: string): string {
  return code
    .split('\n')
    .map((l) => l.replace(PROMPT, ''))
    .join('\n')
    .trim()
}

export function CodeBlock({ lang, code, children, projectId }: { lang: string; code: string; children: ReactNode; projectId?: string }) {
  const runnable = !!projectId && (SHELL.has(lang) || (!lang && PROMPT_START.test(code)))
  const run = runnable ? (
    <button type="button" className="code-run" onClick={() => runInTerminal(projectId!, commandOf(code))} title="Rodar no terminal do projeto">
      <Play size={11} /> Rodar
    </button>
  ) : null
  return (
    <CodeFrame lang={lang} code={code} actions={run}>
      {children}
    </CodeFrame>
  )
}

/** A fenced block of a message: a CodeBlock, or the diagram when it is mermaid. */
export function PreBlock({ children, projectId }: { children?: ReactNode; projectId?: string }) {
  const pre = readPre(children)
  const block = (
    <CodeBlock lang={pre.lang} code={pre.raw} projectId={projectId}>
      {pre.children}
    </CodeBlock>
  )
  return pre.lang === 'mermaid' ? <MermaidBlock code={pre.raw} fallback={block} /> : block
}
