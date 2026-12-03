// What the preview shows for a file's content, wherever the file is.
import { useState, type ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import type { ArtifactContent } from '../types'
import { fenced } from '../artifacts'
import { Rich } from './Rich'
import { MediaView } from './MediaView'
import { BigDiagram } from './ArtifactFrame'
import { PdfView, ZoomText } from './ViewerZoom'

type Outcome = { ok: boolean; error?: string }

const mb = (n: number) => (n / 1024 / 1024).toFixed(1).replace('.', ',')

/** no preview for this one: said here, with the way out; a refusal stays beside the button */
export function NoPreview({ text, open }: { text: string; open?: () => Promise<Outcome> }) {
  const [error, setError] = useState<string | null>(null)
  const ask = () => {
    setError(null)
    void open!()
      .then((r) => { if (!r.ok) setError(r.error ?? 'Não foi possível abrir.') })
      .catch((e) => setError(String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')))
  }
  return (
    <div className="art-nopreview">
      <p className="art-note">{text}</p>
      {open && (
        <button type="button" onClick={ask}>
          <ExternalLink size={14} /> Abrir no app padrão
        </button>
      )}
      {error && <span className="art-error" role="alert">{error}</span>}
    </div>
  )
}

interface Props {
  content: ArtifactContent
  name: string
  /** where the window reads the file's bytes */
  url: string
  markdown: { filesIn: string; linkBase: string; imageSrc: (src: string) => string; onLink: (href: string) => boolean }
  open?: () => Promise<Outcome>
}

export function ContentBody({ content, name, url, markdown, open }: Props): ReactNode {
  if (content.kind === 'missing') return <p className="art-note" role="alert">O arquivo não existe mais.</p>
  if (content.kind === 'too-big') return <NoPreview text={`Arquivo grande demais para pré-visualizar (${mb(content.size)} MB).`} open={open} />
  if (content.kind === 'none') return <NoPreview text={content.folder ? 'Pastas não têm prévia.' : 'Este tipo de arquivo não tem prévia.'} open={open} />
  if (content.kind === 'pdf') return <PdfView key={url} src={url} name={name} />
  if (content.kind === 'video' || content.kind === 'image' || content.kind === 'audio') return <MediaView key={url} src={url} kind={content.kind} name={name} />
  if (!('text' in content)) return null
  if (content.kind === 'html' || content.kind === 'svg') return <iframe className="art-frame" sandbox="" src={url} title={name} />
  return (
    <ZoomText>
      {content.kind === 'md' ? (
        <Rich text={content.text} {...markdown} />
      ) : content.kind === 'mermaid' ? (
        <BigDiagram code={content.text} />
      ) : (
        <Rich text={fenced(content.text, content.lang ?? '')} />
      )}
    </ZoomText>
  )
}
