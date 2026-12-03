import { useState, type SyntheticEvent } from 'react'
import { Film, Image, Music, Pause, Play } from 'lucide-react'
import { showArtifact, thumbUrl, type ArtifactTarget } from '../artifacts'
import { api } from '../api'
import type { MediaItem } from '../media-items'
import { MEDIA_FAILED } from './MediaView'
import './media-strip.css'

/** how many tiles show before "+N" */
const SHOWN = 6
const stop = (e: SyntheticEvent) => e.stopPropagation()

/**
 * A row of previews: a thumbnail for images and videos (a click opens the viewer) and a button for sounds.
 * Nothing of the media itself loads before a click; a player exists only while one is open.
 */
export function MediaStrip({ projectId, threadId, items, label }: { projectId: string; threadId: string; items: MediaItem[]; label?: string }) {
  const [all, setAll] = useState(false)
  const [playing, setPlaying] = useState<string | null>(null)
  // keyed with the write time: a file written again is tried again
  const [failed, setFailed] = useState<Set<string>>(() => new Set())
  const [blank, setBlank] = useState<Set<string>>(() => new Set())
  if (!items.length) return null
  const id = (m: MediaItem) => `${m.key}@${m.at}`
  const fail = (m: MediaItem) => setFailed((s) => new Set(s).add(id(m)))
  // the newest ones; "+N" brings the older
  const shown = all ? items : items.slice(-SHOWN)
  const player = items.find((m) => m.key === playing && m.kind === 'audio')
  const broken = shown.filter((m) => failed.has(id(m)))

  const targetOf = (m: MediaItem): ArtifactTarget =>
    m.path ? { projectId, path: m.path, threadId } : { url: m.url, name: m.name, media: m.kind }

  const open = async (m: MediaItem) => {
    if (m.path) {
      const found = await api.readArtifact({ projectId, path: m.path }).catch(() => null)
      if (!found || found.kind === 'missing') return fail(m)
    }
    setFailed((s) => new Set([...s].filter((k) => k !== id(m))))
    if (m.kind === 'audio') setPlaying((p) => (p === m.key ? null : m.key))
    else showArtifact(targetOf(m), items.filter((o) => o.kind !== 'audio' && !failed.has(id(o))).map(targetOf))
  }

  return (
    <div className="mstrip" onClick={stop} onKeyDown={stop}>
      {label && <span className="mstrip-label">{label}</span>}
      <div className="mstrip-row">
        {!all && items.length > SHOWN && (
          <button type="button" className="mstrip-more" onClick={() => setAll(true)} aria-label={`Mostrar mais ${items.length - SHOWN} mídias`}>
            +{items.length - SHOWN}
          </button>
        )}
        {shown.map((m) =>
          m.kind === 'audio' ? (
            <button key={m.key} type="button" className="mstrip-audio" title={`${m.where} — ouvir`} aria-pressed={playing === m.key} onClick={() => void open(m)}>
              {playing === m.key ? <Pause size={13} /> : <Play size={13} />}
              <span>{m.name}</span>
            </button>
          ) : (
            <button key={m.key} type="button" className="mstrip-thumb" title={`${m.where} — abrir`} aria-label={`Abrir ${m.name}`} onClick={() => void open(m)}>
              {blank.has(id(m)) ? (
                m.kind === 'video' ? <Film size={20} /> : <Image size={20} />
              ) : (
                <img src={thumbUrl(m.url, m.at)} alt="" loading="lazy" decoding="async" onError={() => setBlank((s) => new Set(s).add(id(m)))} />
              )}
              {m.kind === 'video' && <Play size={14} className="mstrip-play" />}
            </button>
          )
        )}
      </div>
      {player && (
        <div className="mstrip-player">
          <Music size={13} />
          <span title={player.where}>{player.name}</span>
          <audio key={id(player)} src={player.url} controls autoPlay preload="none" onError={() => { fail(player); setPlaying(null) }} />
        </div>
      )}
      {broken.map((m) => (
        <p key={m.key} className="mstrip-error" role="alert">
          {m.name}: {MEDIA_FAILED}
        </p>
      ))}
    </div>
  )
}
