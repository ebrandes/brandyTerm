import { useState } from 'react'
import { MemoryStick } from 'lucide-react'
import type { MemoryView } from '../../../shared/memory-admit.ts'
import type { Project } from '../types'
import { meterView } from '../memory-meter-view'
import { api } from '../api'
import { report } from '../notice'
import './memory-meter.css'

/**
 * Free memory of the machine and what each running thread takes; hidden while no thread is alive.
 * `machine`: the paired machine it belongs to (none: this one).
 */
export function MemoryMeter({ memory, projects, machine }: { memory?: MemoryView; projects: Project[]; machine?: string }) {
  const [open, setOpen] = useState(false)
  if (!memory) return null
  const v = meterView(memory, projects)
  const park = v.parkable
  return (
    <div className={`memory-meter mem-${v.level}`}>
      <button className="memory-main" aria-expanded={open} onClick={() => setOpen(!open)} title={machine ? `Memória de ${machine}` : 'Memória da máquina'}>
        <MemoryStick size={13} />
        {machine && <span className="memory-machine">{machine}</span>}
        <span className="memory-bar" aria-hidden="true">
          <span style={{ width: `${v.free ?? 0}%` }} />
        </span>
        <span className="memory-label">{v.label}</span>
      </button>
      {open && (
        <div className="memory-list">
          {v.rows.length === 0 && <div className="memory-empty">Nenhuma thread rodando.</div>}
          {v.rows.map((r) => (
            <div key={r.threadId} className="memory-row">
              <span className="memory-row-name" title={`${r.title} · ${r.project}`}>
                {r.title}
                <small>{r.project}</small>
              </span>
              <span className="memory-row-gb">{r.gb}</span>
            </div>
          ))}
        </div>
      )}
      {park && (
        <button className="memory-park" onClick={() => void api.parkThread({ projectId: park.projectId, threadId: park.threadId }).catch(report)}>
          Interromper e retomar depois
          <small>{park.title}</small>
        </button>
      )}
    </div>
  )
}
