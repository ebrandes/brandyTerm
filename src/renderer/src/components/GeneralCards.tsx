import { ArrowRight, Loader2 } from 'lucide-react'
import type { GeneralMessage, GeneralOption, GeneralProposal } from '../../../shared/general-chat.ts'

type CloneOption = Extract<GeneralOption, { kind: 'clone' }>

const repoLabel = (o: CloneOption): string => [o.fullName ?? o.repo, o.private ? 'privado' : '', o.description].filter(Boolean).join(' · ')

const label = (o: GeneralOption): string => (o.kind === 'forward' ? o.name : o.kind === 'clone' ? repoLabel(o) : o.path)

const confirmLabel = (o: GeneralOption): string => (o.kind === 'forward' ? `Encaminhar a ${o.name}` : o.kind === 'create' ? 'Criar projeto' : o.kind === 'clone' ? 'Clonar e adicionar' : 'Abrir e adicionar')

/** what the running proposal is doing */
const busyLabel = (options: GeneralOption[]): string =>
  options.some((o) => o.kind === 'clone') ? 'Clonando…' : options.some((o) => o.kind === 'create') ? 'Criando…' : options.some((o) => o.kind === 'open') ? 'Abrindo…' : 'Encaminhando…'

const STATUS = { cancelled: 'Cancelado.', failed: 'Não foi concluído.', done: 'Concluído.' } as const

function Detail({ option: o }: { option: GeneralOption }) {
  if (o.kind === 'open') return <p className="gen-path">{o.path}</p>
  if (o.kind === 'create') {
    return (
      <dl className="gen-clone">
        <dt>Nome</dt>
        <dd>{o.name}</dd>
        <dt>Pasta</dt>
        <dd>{o.path}</dd>
        <dt>Situação</dt>
        <dd>{o.exists ? 'pasta vazia que já existe' : 'a pasta será criada'}</dd>
      </dl>
    )
  }
  if (o.kind !== 'clone') return null
  return (
    <dl className="gen-clone">
      <dt>Repositório</dt>
      <dd>{o.fullName ? `${o.fullName}${o.private ? ' · privado' : ''}` : o.repo}</dd>
      {o.description && (
        <>
          <dt>Descrição</dt>
          <dd>{o.description}</dd>
        </>
      )}
      {o.fullName && (
        <>
          <dt>Endereço</dt>
          <dd>{o.repo}</dd>
        </>
      )}
      <dt>Destino</dt>
      <dd>{o.dest}</dd>
    </dl>
  )
}

interface ProposalProps {
  proposal: GeneralProposal
  onConfirm: (option: number) => void
  onCancel: () => void
}

/** What waits for the user's click before anything is sent, opened, cloned or registered. */
function Proposal({ proposal: p, onConfirm, onCancel }: ProposalProps) {
  const only = p.options.length === 1 ? p.options[0] : undefined
  return (
    <div className="gen-card" role="group" aria-label="Confirmação">
      {only && <Detail option={only} />}
      {p.state === 'pending' && (
        <div className="gen-actions">
          {only ? (
            <button className="primary gen-primary" onClick={() => onConfirm(0)}>
              {confirmLabel(only)}
            </button>
          ) : (
            <div className="gen-options">
              {p.options.map((o, i) => (
                <button key={label(o) + i} className="gen-option" onClick={() => onConfirm(i)}>
                  {label(o)}
                </button>
              ))}
            </div>
          )}
          <button className="gen-secondary" onClick={onCancel}>Cancelar</button>
        </div>
      )}
      {p.state === 'running' && (
        <div className="gen-actions">
          <span className="working"><Loader2 size={14} className="spin" /> {busyLabel(p.options)}</span>
          <button className="gen-secondary" onClick={onCancel}>Cancelar</button>
        </div>
      )}
      {(p.state === 'done' || p.state === 'cancelled' || p.state === 'failed') && <p className="gen-status">{STATUS[p.state]}</p>}
    </div>
  )
}

interface Props {
  message: GeneralMessage
  /** the routed project is still registered */
  canOpen: boolean
  /** archived messages are only read: their proposals offer nothing */
  readOnly?: boolean
  onConfirm: (proposalId: string, option: number) => void
  onCancel: (proposalId: string) => void
  onOpenProject: (projectId: string) => void
}

export function GeneralCards({ message: m, canOpen, readOnly, onConfirm, onCancel, onOpenProject }: Props) {
  const p = m.proposal
  const route = m.route
  // once forwarded, the route card says it all
  return (
    <>
      {p && !readOnly && !(p.state === 'done' && route) && (
        <Proposal proposal={p} onConfirm={(i) => onConfirm(p.id, i)} onCancel={() => onCancel(p.id)} />
      )}
      {route && (
        <div className="gen-card gen-route">
          <ArrowRight size={14} />
          {route.created ? (
            <span>Projeto <strong>{route.projectName}</strong> criado</span>
          ) : route.action ? (
            <span>Projeto <strong>{route.projectName}</strong>{route.action === 'cloned' ? ' clonado e adicionado' : ' no app'}</span>
          ) : (
            <span>Encaminhado a <strong>{route.projectName}</strong></span>
          )}
          {canOpen && <button className="gen-secondary" onClick={() => onOpenProject(route.projectId)}>Abrir projeto</button>}
        </div>
      )}
    </>
  )
}
