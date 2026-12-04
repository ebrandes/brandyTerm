import { useLayoutEffect, useState } from 'react'
import type { Project } from '../types'
import { report, showNotice } from '../notice'
import { api } from '../api'

interface Props {
  project: Project
  /** the project's rail button: the popover opens beside it */
  anchor: HTMLElement | null
  /** the popover is gone; refocus: give focus back to the button (not on a click elsewhere) */
  onDone: (refocus: boolean) => void
}

const failed = (r: { ok: boolean; error?: string } | undefined) => {
  if (r && !r.ok) showNotice(r.error ?? 'Não deu para concluir a ação.')
}

/** Rename in a popover beside the project's icon: Enter saves, Esc cancels, an empty name is marked and kept open. */
export function RailRename({ project: p, anchor, onDone }: Props) {
  const [draft, setDraft] = useState(p.name)
  const [invalid, setInvalid] = useState(false)
  const [top, setTop] = useState(0)

  useLayoutEffect(() => {
    const r = anchor?.getBoundingClientRect()
    if (r) setTop(r.top + r.height / 2)
  }, [anchor])

  const save = () => {
    const name = draft.trim()
    if (!name) return setInvalid(true)
    onDone(true)
    if (name !== p.name) void api.renameProject({ projectId: p.id, name }).then(failed, report)
  }

  return (
    <div className="rail-rename" style={{ top }}>
      <input
        className={invalid ? 'invalid' : undefined}
        value={draft}
        autoFocus
        maxLength={80}
        aria-label={`Novo nome de ${p.name}`}
        aria-invalid={invalid || undefined}
        title={invalid ? 'O nome não pode ficar vazio.' : 'Enter salva, Esc cancela'}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          setDraft(e.target.value)
          setInvalid(false)
        }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') save()
          else if (e.key === 'Escape') {
            // the drawer closes on Esc unless someone took it
            e.preventDefault()
            onDone(true)
          }
        }}
        onBlur={() => onDone(false)}
      />
      {invalid && <span className="rail-rename-hint" role="alert">O nome não pode ficar vazio.</span>}
    </div>
  )
}
