import { Globe, SquareTerminal, X } from 'lucide-react'
import type { TrustedDevice } from '../../../shared/remote/machine.ts'
import { lastSeenShort, roleLabel, type DeviceLink } from '../machine-groups'
import { OsIcon } from './MachineChip'

const DOT = { online: 'dot-ok', offline: 'dot-off', unknown: 'rp-dot-hollow' } as const

interface Props {
  device: TrustedDevice
  link: DeviceLink
  onAllow: (set: 'setTerminal' | 'setBrowser', on: boolean) => void
  onRemove: () => void
}

/** A paired device on one line. Actions show on hover or focus; a permission that is on stays in sight. */
export function RemoteDeviceRow({ device: d, link, onAllow, onRemove }: Props) {
  const client = d.role === 'client'
  const phone = d.os === 'phone'
  const meta = client ? lastSeenShort(d.lastSeen) : link.state === 'unknown' ? '' : link.state
  const toggle = (label: string, tip: string, on: boolean, set: 'setTerminal' | 'setBrowser', Icon: typeof Globe) => (
    <button className="rp-act" aria-pressed={on} aria-label={`${label} de ${d.name}`} title={`${label} ${on ? 'liberado' : 'bloqueado'}: ${tip}`} onClick={() => onAllow(set, !on)}>
      <Icon size={13} />
    </button>
  )
  return (
    <div className="rp-item">
      <div className="rp-line" title={`${d.name} · ${roleLabel(d.role)} · ${link.title}`}>
        <span className={`dot ${DOT[link.state]}`} role="img" aria-label={link.title} />
        <OsIcon os={d.os} />
        <span className="rp-item-name">{d.name}</span>
        <span className="rp-meta">{meta}</span>
        <span className="rp-acts">
          {client && phone && toggle('Navegador', 'ver e controlar o navegador interno, com as sessões logadas nele', d.browser, 'setBrowser', Globe)}
          {client && phone && toggle('Terminal', 'um shell completo nas pastas dos projetos', d.terminal, 'setTerminal', SquareTerminal)}
          {client && !phone && (
            <button className="rp-act" disabled aria-pressed={d.terminal} aria-label="Terminal remoto (em breve)" title="Terminal remoto (em breve): disponível numa próxima fase">
              <SquareTerminal size={13} />
            </button>
          )}
          <button className="rp-act danger" aria-label={`Remover ${d.name}`} title="Remover" onClick={onRemove}>
            <X size={13} />
          </button>
        </span>
      </div>
    </div>
  )
}
