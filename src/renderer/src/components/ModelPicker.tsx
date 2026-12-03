import { memo, useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { choiceLabel, familiesOf } from '../../../shared/model-choice'
import { EFFORT_WORD, prefixOf, type ModelPick } from '../../../shared/model-prefix'
import { offeredPick, whyNot } from '../../../shared/model-support'
import { AGENT_NAMES, type AgentId, type AgentInfo } from '../types'
import './model-picker.css'

const AGENTS: AgentId[] = ['claude', 'codex', 'antigravity']
const READ_ONLY = 'Só leitura: lê o projeto e responde, não edita arquivos nem roda comandos'

export interface ModelPickerProps {
  agents: AgentInfo[]
  value?: ModelPick
  onChange: (pick: ModelPick | undefined) => void
  /** a thread's chat: its session belongs to this agent */
  lockedAgent?: AgentId
  /** the coordinator's chat: a choice of another agent is only for the threads */
  coordinatorAgent?: AgentId
  /** what the chip says when nothing of the list is chosen */
  fallback?: string
  /** the project is of this other computer, and `agents` are its own */
  machine?: string
  /** the thread is still in its planning phase */
  planning?: boolean
}

interface Option {
  key: string
  label: string
  on: boolean
  disabled?: boolean
  title?: string
  pick: () => void
}

function Group({ name, options }: { name: string; options: Option[] }) {
  return (
    <div className="model-group" role="group" aria-label={name}>
      <h4>{name}</h4>
      <div>
        {options.map((o) => (
          <button key={o.key} type="button" className={o.on ? 'on' : ''} aria-pressed={o.on} disabled={o.disabled} title={o.title} onClick={o.pick}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** The chip in the message box and its window: agent, model and effort of what is sent from it. */
export const ModelPicker = memo(function ModelPicker({ agents, value, onChange, lockedAgent, coordinatorAgent, fallback, machine, planning }: ModelPickerProps) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    // capture: this Esc must not reach the composer, where it counts towards cancelling the thread
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    }
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointerdown', outside, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('pointerdown', outside, true)
    }
  }, [open])

  const agent = value?.agent ?? lockedAgent
  const effort = value?.effort ?? 'high'
  const families = agent ? familiesOf(agent) : []
  const efforts = families.find((f) => f.family === value?.family)?.efforts ?? []
  const label = value || !fallback ? choiceLabel(value, coordinatorAgent) : fallback

  const offered = (id: AgentId) => familiesOf(id).map((f) => offeredPick(agents, machine, f.family, effort)).find(Boolean)
  const blocked = (id: AgentId): string | undefined => {
    if (lockedAgent && id !== lockedAgent) return 'A thread continua no agente em que foi aberta'
    return offered(id) ? undefined : whyNot(agents, machine, id) ?? whyNot(agents, machine, id, familiesOf(id)[0].family)
  }
  // why the box's agent, or what is chosen of it, cannot run where the project is
  const problem = agent && (value ? whyNot(agents, machine, agent, value.family, value.effort) : whyNot(agents, machine, agent))
  const agentOptions: Option[] = AGENTS.map((id) => {
    const why = blocked(id)
    return {
      key: id,
      label: AGENT_NAMES[id],
      on: agent === id,
      disabled: !!why,
      title: why ?? (id === 'antigravity' ? READ_ONLY : undefined),
      pick: () => {
        if (value?.agent !== id) onChange(offered(id))
      }
    }
  })
  if (!lockedAgent) agentOptions.unshift({ key: 'auto', label: 'Automático', on: !value, title: 'O app e o coordenador escolhem a cada pedido', pick: () => onChange(undefined) })

  const note =
    problem ??
    (agent === 'antigravity'
      ? `${READ_ONLY}.${lockedAgent ? '' : ' Vale para as threads abertas: pedidos de edição não serão feitos.'}`
      : value && coordinatorAgent && value.agent !== coordinatorAgent
        ? `O coordenador continua ${AGENT_NAMES[coordinatorAgent]}: a escolha vale para as threads que ele abrir.`
        : lockedAgent
          ? `A troca vale a partir da próxima resposta da thread${planning ? ' e encerra a fase de plano' : ''}.${value ? '' : ' Escolha um modelo para trocar também o esforço.'}`
          : !value
            ? 'O app e o coordenador escolhem modelo e esforço a cada pedido.'
            : undefined)

  return (
    <div className="model-picker" ref={box}>
      <button type="button" className={`model-chip${value ? ' set' : ''}`} aria-haspopup="dialog" aria-expanded={open} title={`Modelo: ${label}`} onClick={() => setOpen((o) => !o)}>
        <span>{label}</span>
        <ChevronDown size={12} />
      </button>
      {open && (
        <div className="model-pop" role="dialog" aria-label="Agente, modelo e esforço">
          <Group name="Agente" options={agentOptions} />
          {families.length > 0 && (
            <Group
              name="Modelo"
              options={families.map((f) => {
                const next = offeredPick(agents, machine, f.family, effort)
                return { key: f.family, label: f.label, on: value?.family === f.family, disabled: !next, title: next ? undefined : whyNot(agents, machine, f.agent, f.family), pick: () => onChange(next) }
              })}
            />
          )}
          {efforts.length > 0 && (
            <Group
              name="Esforço"
              options={efforts.map((e) => {
                const why = whyNot(agents, machine, value!.agent, value!.family, e)
                return { key: e, label: EFFORT_WORD[e], on: value?.effort === e, disabled: !!why, title: why, pick: () => onChange(offeredPick(agents, machine, value!.family, e)) }
              })}
            />
          )}
          {note && <p>{note}</p>}
          {value && <p>Digitando: <code>{prefixOf(value).trim()}</code></p>}
        </div>
      )}
    </div>
  )
})
