// Presentation of code in markdown, shared by the desktop (CodeBlock.tsx) and the phone (mobile/MobileRich.tsx).
// Nothing here touches the app's api, so the phone page can import it.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { copyText } from '../clipboard'

const LANG = /language-([\w+-]+)/

/** Plain text of a highlighted code node (rehype-highlight splits it into spans). */
export function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (node && typeof node === 'object' && 'props' in node) return textOf((node.props as { children?: ReactNode }).children)
  return ''
}

/** Unwraps react-markdown's <pre><code>: language, raw text and highlighted children. */
export function readPre(children: ReactNode): { lang: string; raw: string; children: ReactNode } {
  const code = Array.isArray(children) ? children[0] : children
  const props = (code as { props?: { className?: string; children?: ReactNode } })?.props ?? {}
  const lang = LANG.exec(props.className ?? '')?.[1]?.toLowerCase() ?? ''
  return { lang, raw: textOf(props.children).replace(/\n$/, ''), children: props.children }
}

function CopyButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      onClick={() => {
        void copyText(code).then((ok) => {
          if (!ok) return
          setCopied(true)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => setCopied(false), 1200)
        })
      }}
      title="Copiar"
      aria-label={copied ? 'Copiado' : 'Copiar código'}
    >
      {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copiado' : 'Copiar'}
    </button>
  )
}

/** The framed code block: language, copy, extra actions of whoever renders it. */
export function CodeFrame({ lang, code, children, actions }: { lang: string; code: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="code-block">
      <div className="code-head">
        <span>{lang || 'texto'}</span>
        <CopyButton code={code} />
        {actions}
      </div>
      <pre>
        <code className={lang ? `hljs language-${lang}` : 'hljs'}>{children}</code>
      </pre>
    </div>
  )
}

/** Short inline code (paths, flags, names) stays on one line; long snippets may wrap. */
const SHORT_INLINE = 40

export function InlineCode({ children, className }: { children?: ReactNode; className?: string }) {
  const short = textOf(children).length <= SHORT_INLINE
  return <code className={[className, short ? 'nowrap' : ''].filter(Boolean).join(' ') || undefined}>{children}</code>
}
