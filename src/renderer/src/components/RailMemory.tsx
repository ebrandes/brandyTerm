import { useEffect, useRef, useState } from 'react'
import { MemoryStick } from 'lucide-react'
import type { MemoryView } from '../../../shared/memory-admit.ts'
import type { Project } from '../types'
import { meterView, remoteMeters } from '../memory-meter-view'
import { RailButton } from './RailButton'
import { MemoryMeter } from './MemoryMeter'

interface Meter {
  id: string
  /** none: this machine */
  name?: string
  memory: MemoryView
  projects: Project[]
}

/**
 * The rail's memory slot: one small button per machine with a thread alive (this one, then each paired one),
 * colored by its level. A click opens the full meter beside the rail, with its threads and the park button.
 */
export function RailMemory({ memory, projects }: { memory?: MemoryView; projects: Project[] }) {
  const [open, setOpen] = useState<{ id: string; top: number } | null>(null)
  const pop = useRef<HTMLDivElement>(null)
  const meters: Meter[] = [
    ...(memory ? [{ id: 'local', memory, projects }] : []),
    ...remoteMeters(projects)
  ]
  const shown = open && meters.find((m) => m.id === open.id)
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null)
    const down = (e: PointerEvent) => {
      const t = e.target as Element
      if (!pop.current?.contains(t) && !t.closest?.('.rail-memory')) setOpen(null)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', down)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', down)
    }
  }, [open])
  if (!meters.length) return null
  return (
    <>
      {meters.map((m) => {
        const v = meterView(m.memory, m.projects)
        const who = m.name ? `Memória de ${m.name}` : 'Memória desta máquina'
        return (
          <RailButton
            key={m.id}
            label={`${who}: ${v.label}`}
            className={`rail-memory mem-${v.level}${open?.id === m.id ? ' on' : ''}`}
            aria-expanded={open?.id === m.id}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              setOpen(open?.id === m.id ? null : { id: m.id, top: r.bottom })
            }}
          >
            <MemoryStick size={17} aria-hidden />
            <span className="rail-memory-pct" aria-hidden>{v.free === null ? '?' : `${v.free}%`}</span>
          </RailButton>
        )
      })}
      {shown && (
        <div ref={pop} className="rail-memory-pop" style={{ top: open.top }} role="dialog" aria-label={shown.name ? `Memória de ${shown.name}` : 'Memória desta máquina'}>
          <MemoryMeter memory={shown.memory} projects={shown.projects} machine={shown.name} />
        </div>
      )}
    </>
  )
}
