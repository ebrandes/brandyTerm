// The preview of a file or folder anywhere on this disk (outside the project, or named in the general chat).
import { useCallback, useEffect, useState } from 'react'
import { Copy } from 'lucide-react'
import { NO_PROJECT } from '../../../shared/file-links.ts'
import type { FilePreview } from '../../../shared/file-preview.ts'
import { api } from '../api'
import { resolveRelative, showArtifact } from '../artifacts'
import { report } from '../notice'
import { ContentBody } from './ContentBody'
import { Frame } from './ArtifactFrame'

/** images of a Markdown file: web and data as they are, files beside it through its preview address */
function besideSrc(url: string, src: string): string {
  if (/^(https?:|data:)/i.test(src)) return src
  const rel = resolveRelative('', src)
  return rel ? url.slice(0, url.lastIndexOf('/') + 1) + rel.split('/').map(encodeURIComponent).join('/') : ''
}

function DiskBody({ path, file }: { path: string; file: FilePreview }) {
  const dir = path.replace(/\\/g, '/').replace(/\/[^/]*$/, '')
  const imageSrc = useCallback((src: string) => besideSrc(file.url, src), [file.url])
  const onLink = useCallback(
    (href: string) => {
      if (/^(https?:|mailto:)/i.test(href) || href.startsWith('#')) return false
      const next = resolveRelative(dir, href)
      if (next) showArtifact({ disk: next })
      return true
    },
    [dir]
  )
  return (
    <ContentBody
      content={file.content}
      name={path}
      url={file.url}
      markdown={{ filesIn: NO_PROJECT, linkBase: dir, imageSrc, onLink }}
      open={() => api.files.open(path)}
    />
  )
}

export function DiskFile({ path }: { path: string }) {
  const [read, setRead] = useState<{ path: string; file: FilePreview | null } | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    let live = true
    void api.files
      .preview(path)
      .catch(() => null)
      .then((file) => live && setRead({ path, file }))
    return () => {
      live = false
    }
  }, [path])
  const copy = () =>
    void navigator.clipboard
      .writeText(path)
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1200)
      })
      .catch(report)
  const now = read?.path === path ? read : null
  return (
    <Frame
      title={path.split(/[\\/]/).filter(Boolean).pop() ?? path}
      sub={path}
      bodyClass="art-split"
      actions={
        <button onClick={copy} title="Copiar caminho">
          <Copy size={14} /> {copied ? 'Copiado' : 'Copiar caminho'}
        </button>
      }
    >
      <div className="art-main">
        <div className="art-content" key={path}>
          {!now ? <p className="art-note">Carregando…</p> : now.file ? <DiskBody path={path} file={now.file} /> : <p className="art-note" role="alert">O arquivo não existe mais.</p>}
        </div>
      </div>
    </Frame>
  )
}
