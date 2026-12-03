// Zoom inside the preview: images, PDFs and text. Whatever mounts one of these makes the header's zoom appear.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { zoomBy, type ZoomAction } from '../viewer-zoom'

let zoom = 1
let mounted = 0
const subs = new Set<() => void>()
const notify = () => subs.forEach((f) => f())
const subscribe = (f: () => void) => {
  subs.add(f)
  return () => subs.delete(f)
}

export function zoomView(action: ZoomAction): void {
  zoom = zoomBy(zoom, action)
  notify()
}

export const useZoom = (): number => useSyncExternalStore(subscribe, () => zoom)
export const useZoomable = (): boolean => useSyncExternalStore(subscribe, () => mounted > 0)

function useZoomTarget(): number {
  useEffect(() => {
    mounted++
    notify()
    return () => {
      mounted--
      notify()
    }
  }, [])
  return useZoom()
}

/** text, Markdown, diagrams and diffs */
export function ZoomText({ children }: { children: ReactNode }) {
  return <div className="art-zoom" style={{ zoom: useZoomTarget() }}>{children}</div>
}

/** an image: 100% is the size that fits the window; bigger scrolls */
export function ZoomImage({ src, name, onError }: { src: string; name: string; onError: () => void }) {
  const z = useZoomTarget()
  const ref = useRef<HTMLImageElement>(null)
  const [fit, setFit] = useState(0)
  const measure = () => {
    const img = ref.current
    const box = img?.parentElement
    if (!img || !box || !img.naturalWidth) return
    setFit(img.naturalWidth * Math.min(1, (box.clientWidth - 32) / img.naturalWidth, (box.clientHeight - 32) / img.naturalHeight))
  }
  return (
    <div className="art-zoombox">
      <img
        ref={ref}
        className="art-media"
        src={src}
        alt={name}
        onLoad={measure}
        onError={onError}
        style={z === 1 || !fit ? undefined : { width: fit * z, maxWidth: 'none', maxHeight: 'none' }}
      />
    </div>
  )
}

/** Chromium's PDF viewer, fitted to the width of a frame that grows and shrinks with the zoom: it keeps
 * refitting as the frame changes (Ctrl+wheel over the page itself is the viewer's own zoom). */
export function PdfView({ src, name }: { src: string; name: string }) {
  const z = useZoomTarget()
  return (
    <div className="art-zoombox pdf">
      <iframe className="art-pdf" style={{ width: `${z * 100}%` }} src={`${src}#view=FitH&navpanes=0`} title={name} />
    </div>
  )
}
