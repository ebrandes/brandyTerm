// The picture of the page. One finger taps it, or drags to scroll it; two fingers zoom and move the picture here.
import { useRef } from 'react'
import type { MirrorInput } from '../../../shared/remote/mirror.ts'
import { moved, scrollInput, tapInput, type Point } from './mirror-gestures.ts'
import { MAX_SCALE, ZOOM_STEP, pinchView, type View } from './mirror-zoom.ts'
import type { Frame } from './use-mirror.ts'
import { useZoom } from './use-zoom.ts'

/** a long drag scrolls as it goes, in steps of this many screen pixels */
const STEP = 60

interface Touch { id: number; start: Point; last: Point; dragging: boolean }
interface Pinch { ids: [number, number]; from: [Point, Point]; view: View }

export function MirrorScreen({ frame, send, tapped }: {
  frame: Frame; send: (items: (MirrorInput | null)[]) => void; tapped: () => void
}) {
  const stage = useRef<HTMLDivElement>(null)
  const picture = useRef<HTMLImageElement>(null)
  const zoom = useZoom(stage, picture)
  const fingers = useRef(new Map<number, Point>())
  const touch = useRef<Touch | null>(null)
  const pinch = useRef<Pinch | null>(null)

  /** the box of the picture as seen, zoom included, so a touch lands on the right spot of the page */
  const area = (): DOMRect => picture.current!.getBoundingClientRect()
  const release = (pointerId: number): void => {
    fingers.current.delete(pointerId)
    if (fingers.current.size === 0) pinch.current = null
  }
  const { scale, x, y } = zoom.view

  return (
    <div className="m-stage" ref={stage}>
      <div
        className="m-surface"
        // keeps the phone keyboard open while touching the page
        onMouseDown={e => e.preventDefault()}
        onPointerDown={e => {
          const at = { x: e.clientX, y: e.clientY }
          e.currentTarget.setPointerCapture(e.pointerId)
          fingers.current.set(e.pointerId, at)
          if (fingers.current.size === 1) {
            // outside the picture there is nothing of the page to touch
            if (e.target === e.currentTarget && !isOver(at, area())) return
            touch.current = { id: e.pointerId, start: at, last: at, dragging: false }
          } else if (fingers.current.size === 2) {
            // a second finger makes it a zoom: nothing more goes to the page until all fingers lift
            touch.current = null
            const [[a, first], [b, second]] = [...fingers.current]
            pinch.current = { ids: [a, b], from: [zoom.inStage(first), zoom.inStage(second)], view: zoom.current.current }
          }
        }}
        onPointerMove={e => {
          if (!fingers.current.has(e.pointerId)) return
          const at = { x: e.clientX, y: e.clientY }
          fingers.current.set(e.pointerId, at)
          const p = pinch.current
          if (p) {
            const [a, b] = p.ids.map(id => fingers.current.get(id))
            if (a && b) zoom.apply(pinchView(p.view, ...p.from, zoom.inStage(a), zoom.inStage(b)))
            return
          }
          const t = touch.current
          if (!t || t.id !== e.pointerId) return
          t.dragging ||= moved(t.start, at)
          if (!t.dragging || Math.hypot(at.x - t.last.x, at.y - t.last.y) < STEP) return
          send([scrollInput(t.last, at, area(), frame)])
          t.last = at
        }}
        onPointerUp={e => {
          release(e.pointerId)
          const t = touch.current
          if (!t || t.id !== e.pointerId) return
          touch.current = null
          const at = { x: e.clientX, y: e.clientY }
          if (t.dragging || moved(t.start, at)) return send([scrollInput(t.last, at, area(), frame)])
          tapped()
          send([tapInput(at, area(), frame)])
        }}
        onPointerCancel={e => {
          release(e.pointerId)
          touch.current = null
        }}
      >
        <img
          ref={picture} className="m-screen" src={frame.src} alt="Navegador do computador, ao vivo" draggable={false}
          style={{ transform: `translate(${x}px, ${y}px) scale(${scale})` }}
        />
      </div>
      <div className="m-zoom" onMouseDown={e => e.preventDefault()}>
        <button disabled={scale <= 1} onClick={() => zoom.zoomBy(1 / ZOOM_STEP)} aria-label="Diminuir zoom">−</button>
        <button className="level" disabled={scale <= 1} onClick={zoom.fit} aria-label="Ajustar à tela">
          {scale <= 1 ? '100%' : `${Math.round(scale * 100)}%`}
        </button>
        <button disabled={scale >= MAX_SCALE} onClick={() => zoom.zoomBy(ZOOM_STEP)} aria-label="Aumentar zoom">+</button>
      </div>
    </div>
  )
}

const isOver = (p: Point, box: DOMRect): boolean =>
  p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom
