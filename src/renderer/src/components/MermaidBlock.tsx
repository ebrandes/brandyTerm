import { useEffect, useState, type ReactNode } from 'react'
import { showArtifact } from '../artifacts'
import { themeStore, useTheme } from '../theme.ts'
import { mermaidConfig } from '../themes/mermaid-config.ts'
import { readVar } from '../themes/read-var.ts'
import type { ThemeId } from '../../../shared/themes.ts'

type Mermaid = (typeof import('mermaid'))['default']

/** mermaid is heavy: loaded on the first diagram, initialized again only when the theme changes */
let loader: Promise<Mermaid> | null = null
let initialized: ThemeId | null = null
let seq = 0

function loadMermaid(): Promise<Mermaid> {
  loader ??= import('mermaid').then((m) => m.default)
  return loader
}

/** Called right before render: the config always matches the colors on screen at that moment. */
function followTheme(m: Mermaid): Mermaid {
  const id = themeStore.get()
  if (id !== initialized) {
    m.initialize(mermaidConfig(id, readVar))
    initialized = id
  }
  return m
}

/** A Mermaid diagram from an answer or a file; falls back to `fallback` when the code does not parse. */
export function MermaidBlock({ code, large, fallback }: { code: string; large?: boolean; fallback: ReactNode }) {
  const [svg, setSvg] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const theme = useTheme()
  useEffect(() => {
    let live = true
    setFailed(false)
    void loadMermaid()
      .then((m) => followTheme(m).render(`mmd-${++seq}`, code))
      .then((r) => live && setSvg(r.svg))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [code, theme])
  if (failed) return <>{fallback}</>
  if (!svg) return <div className="mermaid-block loading">Desenhando diagrama…</div>
  return (
    <div
      className={`mermaid-block${large ? ' large' : ' clickable'}`}
      onClick={large ? undefined : () => showArtifact({ inline: 'mermaid', code })}
      title={large ? undefined : 'Ampliar diagrama'}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
