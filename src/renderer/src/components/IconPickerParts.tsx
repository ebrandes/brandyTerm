// Pieces of the "Mudar ícone…" popover (ProjectIconPicker.tsx): an option row, the icon grid, the colors.
import type { ReactNode } from 'react'
import { PROJECT_COLORS, PROJECT_ICONS, type ProjectIconName } from '../project-look.ts'
import { ICONS } from './ProjectIcon'

/** the list icons' names, for screen readers and the tooltip */
const ICON_NAMES: Record<ProjectIconName, string> = {
  anchor: 'Âncora', bird: 'Pássaro', book: 'Livro', camera: 'Câmera', cat: 'Gato', cloud: 'Nuvem',
  coffee: 'Café', compass: 'Bússola', crown: 'Coroa', feather: 'Pena', fish: 'Peixe', flame: 'Chama',
  gem: 'Joia', globe: 'Globo', heart: 'Coração', leaf: 'Folha', moon: 'Lua', mountain: 'Montanha',
  music: 'Música', palette: 'Paleta', puzzle: 'Quebra-cabeça', rocket: 'Foguete', star: 'Estrela', zap: 'Raio'
}

export type PickKind = 'initials' | 'logo' | 'image' | 'set'

interface OptionProps {
  kind: PickKind
  chosen: PickKind
  label: string
  /** shown at the right: an input, a thumbnail or a hint */
  extra?: ReactNode
  disabled?: boolean
  onChoose: (kind: PickKind) => void
}

/** one radio row; the whole row is the label, so a click anywhere chooses it */
export function PickOption({ kind, chosen, label, extra, disabled, onChoose }: OptionProps) {
  return (
    <label className={`icon-pick-opt${chosen === kind ? ' on' : ''}${disabled ? ' off' : ''}`}>
      <input
        type="radio"
        name="icon-pick-kind"
        value={kind}
        checked={chosen === kind}
        disabled={disabled}
        onChange={() => onChoose(kind)}
      />
      <span className="icon-pick-label">{label}</span>
      {extra}
    </label>
  )
}

/** the picture's thumbnail at the right of a row */
export const Thumb = ({ url }: { url: string }) => <img className="icon-pick-thumb" src={url} alt="" draggable={false} />

/** the list icons, in the chosen color when one of them is selected */
export function IconGrid({ icon, active, color, onPick }: { icon: ProjectIconName | null; active: boolean; color: number; onPick: (i: ProjectIconName) => void }) {
  return (
    <div className="icon-pick-grid" role="group" aria-label="Ícones da lista">
      {PROJECT_ICONS.map((name) => {
        const Icon = ICONS[name]
        const on = active && icon === name
        return (
          <button
            key={name}
            type="button"
            className={`icon-pick-ic${on ? ' on' : ''}`}
            aria-pressed={on}
            aria-label={ICON_NAMES[name]}
            title={ICON_NAMES[name]}
            style={on ? { color: `var(--proj-${color})` } : undefined}
            onClick={() => onPick(name)}
          >
            <Icon size={17} aria-hidden />
          </button>
        )
      })}
    </div>
  )
}

/** the eight --proj-N colors */
export function ColorRow({ color, onPick }: { color: number; onPick: (c: number) => void }) {
  return (
    <div className="icon-pick-colors" role="radiogroup" aria-label="Cor">
      {Array.from({ length: PROJECT_COLORS }, (_, i) => i + 1).map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={color === c}
          aria-label={`Cor ${c}`}
          className={`icon-pick-sw${color === c ? ' on' : ''}`}
          style={{ ['--sw' as string]: `var(--proj-${c})` }}
          onClick={() => onPick(c)}
        />
      ))}
    </div>
  )
}
