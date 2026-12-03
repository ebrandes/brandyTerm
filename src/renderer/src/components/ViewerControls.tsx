// The preview's header controls: previous and next file of the block, and zoom; buttons, keys and Ctrl+wheel.
import { useEffect } from 'react'
import { ChevronLeft, ChevronRight, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { stepArtifact, useArtifact, useGallery } from '../artifacts'
import { galleryLabel, galleryStep } from '../viewer-gallery'
import { MAX_ZOOM, MIN_ZOOM, zoomKey, zoomLabel } from '../viewer-zoom'
import { useZoom, useZoomable, zoomView } from './ViewerZoom'

/** arrows typed here belong to the field or player, not to the preview */
const OWN_ARROWS = 'input, textarea, select, video, audio, [contenteditable="true"], [role="menu"]'
const WHEEL_STEP = 40

/** `files`: whether this dialog walks through files (the one opened from a message does) */
export function ViewerControls({ files }: { files: boolean }) {
  const target = useArtifact()
  const walk = useGallery()
  const gallery = files ? walk : null
  const zoomable = useZoomable()
  const zoom = useZoom()
  // every file starts at its own size
  useEffect(() => zoomView('reset'), [target])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = zoomKey(e)
      const delta = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
      if (action) zoomView(action)
      else if (files && delta && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !(e.target as Element).closest?.(OWN_ARROWS)) stepArtifact(delta)
      else return
      // neither the app behind nor the window's own zoom gets these
      e.preventDefault()
      e.stopPropagation()
    }
    let turned = 0
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      turned += e.deltaY
      if (Math.abs(turned) < WHEEL_STEP) return
      zoomView(turned < 0 ? 'in' : 'out')
      turned = 0
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('wheel', onWheel, { capture: true, passive: false })
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('wheel', onWheel, true)
    }
  }, [files])
  return (
    <>
      {gallery && (
        <span className="art-group art-nav">
          <button onClick={() => stepArtifact(-1)} disabled={!galleryStep(gallery, -1)} title="Arquivo anterior (←)">
            <ChevronLeft size={14} /> Anterior
          </button>
          <span className="art-count" aria-live="polite">{galleryLabel(gallery)}</span>
          <button onClick={() => stepArtifact(1)} disabled={!galleryStep(gallery, 1)} title="Próximo arquivo (→)">
            Próximo <ChevronRight size={14} />
          </button>
        </span>
      )}
      {zoomable && (
        <span className="art-group art-zoom-controls">
          <button onClick={() => zoomView('out')} disabled={zoom <= MIN_ZOOM} title="Diminuir (Ctrl+-)" aria-label="Diminuir zoom">
            <ZoomOut size={14} />
          </button>
          <span className="art-count" aria-live="polite">{zoomLabel(zoom)}</span>
          <button onClick={() => zoomView('in')} disabled={zoom >= MAX_ZOOM} title="Aumentar (Ctrl+=)" aria-label="Aumentar zoom">
            <ZoomIn size={14} />
          </button>
          <button onClick={() => zoomView('reset')} disabled={zoom === 1} title="Tamanho original (Ctrl+0)" aria-label="Tamanho original">
            <RotateCcw size={14} />
          </button>
        </span>
      )}
    </>
  )
}
