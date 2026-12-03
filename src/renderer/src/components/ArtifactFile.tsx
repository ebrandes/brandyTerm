import { useCallback, useEffect, useMemo, useState } from 'react'
import { Code, Copy, FileDiff } from 'lucide-react'
import type { ArtifactContent, ThreadFile } from '../types'
import { artifactUrl, markdownImageSrc, resolveRelative, showArtifact, type ArtifactTarget } from '../artifacts'
import { api } from '../api'
import { hostView } from '../remote/host-file'
import { HostFile } from './HostFile'
import { ContentBody, NoPreview } from './ContentBody'
import { ZoomText } from './ViewerZoom'
import { parseId } from '../remote/route'
import { useFileDiffs, diffStat } from '../useFileDiffs'
import { Frame } from './ArtifactFrame'
import { ArtifactFileList } from './ArtifactFileList'
import { DiffStat, DiffView } from './ArtifactDiff'

export type FileTarget = Extract<ArtifactTarget, { path: string }>

const LIST_KEY = 'brandyterm.artifact.files.open'

/** Body of a project file, by kind. */
function FileBody({ target, content }: { target: FileTarget; content: ArtifactContent }) {
  const dir = target.path.includes('/') ? target.path.slice(0, target.path.lastIndexOf('/')) : ''
  const imageSrc = useCallback((src: string) => markdownImageSrc(target.projectId, dir, src), [dir, target.projectId])
  // web links open in the browser; a relative link opens that project file here; anything else (file:, …) does nothing
  const onLink = useCallback(
    (href: string) => {
      if (/^(https?:|mailto:)/i.test(href) || href.startsWith('#')) return false
      const rel = resolveRelative(dir, href)
      if (rel) showArtifact({ projectId: target.projectId, path: rel, threadId: target.threadId })
      return true
    },
    [dir, target.projectId, target.threadId]
  )
  const remote = parseId(target.projectId).machineId !== null
  // a paired machine's media comes over the channel; its pages are never rendered here
  if (hostView(target.projectId, content.kind)) return <HostFile target={target} kind={content.kind} />
  if (remote && content.kind === 'pdf') return <NoPreview text="PDF de um projeto de outra máquina não tem prévia aqui." />
  return (
    <ContentBody
      content={content}
      name={target.path}
      url={artifactUrl(target.projectId, target.path)}
      markdown={{ filesIn: target.projectId, linkBase: dir, imageSrc, onLink }}
      open={remote ? undefined : () => api.openArtifact(target).then(() => ({ ok: true }))}
    />
  )
}

function useListOpen(): [boolean, () => void] {
  const [open, setOpen] = useState(() => localStorage.getItem(LIST_KEY) !== '0')
  const toggle = () =>
    setOpen((o) => {
      localStorage.setItem(LIST_KEY, o ? '0' : '1')
      return !o
    })
  return [open, toggle]
}

/** A project file in the viewer: its thread's files on the side, Código and Diff tabs on top. */
export function FileView({ target, files }: { target: FileTarget; files: ThreadFile[] }) {
  const [read, setRead] = useState<{ target: FileTarget; content: ArtifactContent } | null>(null)
  const content = read?.target === target ? read.content : null
  const [copied, setCopied] = useState(false)
  const [tab, setTab] = useState<'code' | 'diff'>('code')
  const [listOpen, toggleList] = useListOpen()
  useEffect(() => {
    let live = true
    void api
      .readArtifact(target)
      .catch((): ArtifactContent => ({ kind: 'missing' }))
      .then((c) => live && setRead({ target, content: c }))
    return () => {
      live = false
    }
  }, [target])
  const paths = useMemo(() => {
    const list = files.map((f) => f.path)
    return list.includes(target.path) ? list : [target.path, ...list]
  }, [files, target.path])
  const diffs = useFileDiffs(target.projectId, paths)
  const stat = diffStat(diffs[target.path])
  const name = target.path.split('/').pop() ?? target.path
  const copy = () => {
    void navigator.clipboard.writeText(target.path).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    })
  }
  return (
    <Frame
      title={name}
      sub={target.path}
      bodyClass="art-split"
      actions={
        <>
          <button onClick={copy} title="Copiar caminho">
            <Copy size={14} /> {copied ? 'Copiado' : 'Copiar caminho'}
          </button>
        </>
      }
    >
      {files.length > 0 && (
        <ArtifactFileList
          files={files}
          current={target.path}
          diffs={diffs}
          open={listOpen}
          onToggle={toggleList}
          onPick={(path) => showArtifact({ projectId: target.projectId, path, threadId: target.threadId })}
        />
      )}
      <div className="art-main">
        <div className="art-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'code'} className={tab === 'code' ? 'on' : ''} onClick={() => setTab('code')}>
            <Code size={13} /> Código
          </button>
          <button role="tab" aria-selected={tab === 'diff'} className={tab === 'diff' ? 'on' : ''} onClick={() => setTab('diff')}>
            <FileDiff size={13} /> Diff {stat && <DiffStat {...stat} />}
          </button>
        </div>
        <div className="art-content">
          {tab === 'diff' ? (
            <ZoomText>
              <DiffView diff={diffs[target.path]} />
            </ZoomText>
          ) : content ? (
            <FileBody key={target.path} target={target} content={content} />
          ) : (
            <p className="art-note">Carregando…</p>
          )}
        </div>
      </div>
    </Frame>
  )
}
