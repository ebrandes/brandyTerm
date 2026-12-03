import { useEffect, useRef, useState } from 'react'
import { Pencil } from 'lucide-react'
import type { MachineInfo } from '../../../shared/remote/machine.ts'
import { api } from '../api'
import { report } from '../notice'
import { OsIcon } from './MachineChip'

/** This machine's name on one quiet line; a click turns it into a field (Enter or leaving saves, Esc gives up). */
export function RemoteMachineName({ machine }: { machine?: MachineInfo }) {
  const [name, setName] = useState(machine?.name ?? '')
  const [editing, setEditing] = useState(false)
  const dropped = useRef(false)
  useEffect(() => setName(machine?.name ?? ''), [machine?.name])

  const edit = () => {
    dropped.current = false
    setEditing(true)
  }
  const save = () => {
    setEditing(false)
    const v = name.trim()
    if (dropped.current || !v || v === machine?.name) return setName(machine?.name ?? '')
    setName(v)
    void api.remote.rename(v).catch((e) => {
      setName(machine?.name ?? '')
      report(e)
    })
  }

  return (
    <div className="rp-machine">
      {machine && <OsIcon os={machine.os} />}
      {editing ? (
        <input
          autoFocus
          aria-label="Nome desta máquina"
          value={name}
          maxLength={60}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setName(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== 'Escape') return
            e.preventDefault()
            dropped.current = e.key === 'Escape'
            e.currentTarget.blur()
          }}
        />
      ) : (
        <button className="rp-name" onClick={edit} title="Nome desta máquina: clique para editar" aria-label={`Editar o nome desta máquina: ${name}`}>
          <span>{name}</span>
          <Pencil size={11} />
        </button>
      )}
    </div>
  )
}
