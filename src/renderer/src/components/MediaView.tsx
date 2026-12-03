import { useState } from 'react'
import type { MediaKind } from '../../../shared/artifact-types.ts'
import { ZoomImage } from './ViewerZoom'

export const MEDIA_FAILED = 'Não foi possível abrir: o arquivo não existe mais ou o formato não é suportado aqui.'

/** An image, video or sound in the viewer; a failure is said in its place. */
export function MediaView({ src, kind, name }: { src: string; kind: MediaKind; name: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <p className="art-note" role="alert">{MEDIA_FAILED}</p>
  const onError = () => setFailed(true)
  if (kind === 'video') return <video className="art-media" src={src} controls autoPlay playsInline onError={onError} />
  if (kind === 'audio') return <audio className="art-audio" src={src} controls autoPlay onError={onError} />
  return <ZoomImage src={src} name={name} onError={onError} />
}
