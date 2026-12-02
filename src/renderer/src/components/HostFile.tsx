import { useEffect, useMemo, useState } from 'react'
import type { ArtifactContent } from '../types'
import { api } from '../api'
import { hostBlob, hostRead, hostStream, type HostRead } from '../remote/host-file'
import { MediaView } from './MediaView'
import './host-file.css'

/** blob: URL of a file read on its machine; revoked when the view goes away. undefined while loading, null on failure. */
function useHostBlob(read: HostRead | null): string | null | undefined {
  const [url, setUrl] = useState<string | null | undefined>(undefined)
  const key = read ? JSON.stringify(read) : ''
  useEffect(() => {
    if (!read) return
    let live = true
    let made: string | null = null
    setUrl(undefined)
    hostBlob(api, read, (b) => (made = URL.createObjectURL(b))).then(
      (u) => (live ? setUrl(u) : URL.revokeObjectURL(u)),
      () => live && setUrl(null)
    )
    return () => {
      live = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [key]) // `key` is `read` by value: a new object for the same file does not refetch
  return url
}

const FAILED = 'Não foi possível ler o arquivo na outra máquina.'

/** Image, video, sound or page of a remote project in the viewer, streamed from its machine as it plays. */
export function HostFile({ target, kind }: { target: { projectId: string; path: string }; kind: ArtifactContent['kind'] }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    setUrl(undefined)
    hostStream(api, target.projectId, target.path).then(
      (u) => live && setUrl(u),
      () => live && setUrl(null)
    )
    return () => {
      live = false
    }
  }, [target.projectId, target.path])
  if (url === undefined) return <p className="art-note">Carregando…</p>
  if (url === null) return <p className="art-note" role="alert">{FAILED}</p>
  // a page gets an origin of its own with scripts only: it reaches its folder and nothing of the app
  if (kind === 'html') return <iframe key={url} className="art-frame" sandbox="allow-scripts" src={url} title={target.path} />
  return <MediaView key={url} src={url} kind={kind === 'video' || kind === 'audio' ? kind : 'image'} name={target.path} />
}

/** Thumbnail of an image attachment of a remote project (MessageFiles). */
export function HostThumb({ projectId, path, name }: { projectId: string; path: string; name: string }) {
  const read = useMemo(() => hostRead('attach:read', projectId, path), [projectId, path])
  const url = useHostBlob(read)
  if (!url) return <span className="host-thumb">{url === null ? FAILED : 'Carregando…'}</span>
  return <img src={url} alt={name} loading="lazy" />
}
