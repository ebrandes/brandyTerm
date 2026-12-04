import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Project, ProjectLookChoice } from '../types'
import { initials, projectLook, type ProjectIconName, type TileLook } from '../project-look.ts'
import { projectImages } from '../useTileLook'
import { report, reportRefusal } from '../notice'
import { api } from '../api'
import { TileGlyph } from './ProjectIcon'
import { ColorRow, IconGrid, PickOption, Thumb, type PickKind } from './IconPickerParts'
import './icon-picker.css'

interface Props {
  project: Project
  /** the project's rail button: the popover opens beside it */
  anchor: HTMLElement | null
  /** the popover is gone; refocus: give focus back to the button (not on a click elsewhere) */
  onDone: (refocus: boolean) => void
}

/** "Mudar ícone…": initials, the folder's logo, a picture or a list icon, plus the color. Enter saves, Esc closes. */
export function ProjectIconPicker({ project: p, anchor, onDone }: Props) {
  const auto = initials(p.name)
  const box = useRef<HTMLDivElement>(null)
  const [kind, setKind] = useState<PickKind>(p.look?.kind ?? 'initials')
  const [text, setText] = useState(p.look?.kind === 'initials' ? p.look.text ?? '' : '')
  const [icon, setIcon] = useState<ProjectIconName | null>(p.look?.kind === 'set' ? p.look.icon : null)
  const [color, setColor] = useState(p.look?.color ?? projectLook(p.id).color)
  const [dirty, setDirty] = useState(false)
  /** undefined while the main looks */
  const [logo, setLogo] = useState<string | null>()
  const [image, setImage] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [top, setTop] = useState(0)
  const busy = useRef(false)

  useEffect(() => {
    let live = true
    void api.projectIconImage(p.id, 'logo').then((url) => {
      if (!live) return
      setLogo(url)
      // automatic today: the folder's logo is what the tile shows
      if (!p.look && url) setKind('logo')
    }, () => live && setLogo(null))
    if (p.look?.kind === 'image') void api.projectIconImage(p.id).then((url) => live && setImage(url), report)
    return () => {
      live = false
    }
    // asked once, when the popover opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id])

  useLayoutEffect(() => {
    const r = anchor?.getBoundingClientRect()
    const h = box.current?.offsetHeight ?? 0
    if (r) setTop(Math.max(8, Math.min(r.top - 8, window.innerHeight - h - 8)))
  }, [anchor])

  useEffect(() => {
    // the chosen option first (a selector list matches in document order, so it would pick the first radio)
    const radio = (sel: string) => box.current?.querySelector<HTMLElement>(sel)
    ;(radio('input[type=radio]:checked') ?? radio('input[type=radio]'))?.focus()
    // a click outside closes it (not while the file dialog is open: no clicks reach the page then)
    const down = (e: MouseEvent) => {
      const t = e.target as Node
      if (busy.current || box.current?.contains(t) || anchor?.contains(t)) return
      onDone(false)
    }
    document.addEventListener('mousedown', down, true)
    return () => document.removeEventListener('mousedown', down, true)
  }, [anchor, onDone])

  const change = (fn: () => void) => {
    fn()
    setDirty(true)
    setError('')
  }

  const pickImage = async () => {
    busy.current = true
    try {
      const r = await api.pickProjectIcon({ projectId: p.id, color })
      if (r.canceled) return
      if (!r.ok) return setError(r.error ?? 'Não deu para usar essa imagem.')
      // already saved as the look: the rail asks again, and the preview shows it
      projectImages.refresh(p.id)
      setImage(await api.projectIconImage(p.id))
      setKind('image')
      setDirty(false)
      setError('')
    } catch (e) {
      report(e)
    } finally {
      busy.current = false
      box.current?.querySelector<HTMLElement>('input[value=image]')?.focus()
    }
  }

  const choose = (k: PickKind) => {
    if (k === 'image' && !image) return void pickImage()
    change(() => setKind(k))
  }

  const choice = (): ProjectLookChoice => {
    if (kind === 'set' && icon) return { kind, icon, color }
    if (kind === 'logo' || kind === 'image') return { kind, color }
    const t = text.trim()
    return { kind: 'initials', ...(t && t !== auto ? { text: t } : {}), color }
  }

  const save = () => {
    if (kind === 'set' && !icon) return setError('Escolha um ícone da lista.')
    onDone(true)
    if (dirty) void api.setProjectLook({ projectId: p.id, look: choice() }).then(reportRefusal, report)
  }

  const reset = () => {
    onDone(true)
    if (p.look) void api.setProjectLook({ projectId: p.id, look: undefined }).then(reportRefusal, report)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      // the drawer closes on Esc unless someone took it
      e.preventDefault()
      e.stopPropagation()
      onDone(true)
    } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault()
      e.stopPropagation()
      save()
    }
  }

  const url = kind === 'logo' ? logo ?? null : kind === 'image' ? image : null
  const preview: TileLook =
    kind === 'set' && icon ? { kind: 'icon', icon, color }
      : url ? { kind: 'image', color }
        : { kind: 'initials', text: (kind === 'initials' && text.trim()) || auto, color }
  const neutral = preview.kind === 'image'

  return (
    <div ref={box} className="icon-pick" role="dialog" aria-label={`Mudar ícone de ${p.name}`} style={{ top }} onKeyDown={onKeyDown}>
      <div className="icon-pick-head">
        <span className={`icon-pick-preview${neutral ? ' neutral' : ''}`} style={{ ['--tint' as string]: `var(--proj-${color})` }}>
          <TileGlyph look={preview} url={url} size={23} />
        </span>
        <div>
          <strong>{p.name}</strong>
          <div className="icon-pick-sub">Mudar ícone</div>
        </div>
      </div>
      <PickOption
        kind="initials" chosen={kind} label="Iniciais" onChoose={choose}
        extra={
          <input
            className="icon-pick-text"
            value={text}
            placeholder={auto}
            maxLength={2}
            aria-label="Iniciais"
            style={{ color: `var(--proj-${color})` }}
            onChange={(e) => change(() => {
              setText(e.target.value)
              setKind('initials')
            })}
          />
        }
      />
      <PickOption
        kind="logo" chosen={kind} label="Logo da pasta" onChoose={choose} disabled={logo === null}
        extra={logo ? <Thumb url={logo} /> : <span className="icon-pick-hint">{logo === null ? 'nenhum encontrado' : 'procurando…'}</span>}
      />
      <PickOption
        kind="image" chosen={kind} label="Imagem…" onChoose={choose}
        extra={
          <>
            {image ? <Thumb url={image} /> : <span className="icon-pick-hint">PNG, SVG, JPG, WebP, ICO</span>}
            {image && <button type="button" className="icon-pick-link" onClick={() => void pickImage()}>Trocar…</button>}
          </>
        }
      />
      <PickOption kind="set" chosen={kind} label="Ícone da lista" onChoose={choose} />
      <IconGrid icon={icon} active={kind === 'set'} color={color} onPick={(i) => change(() => {
        setIcon(i)
        setKind('set')
      })} />
      <div className="icon-pick-line" />
      <div className="icon-pick-sub icon-pick-cap">Cor</div>
      <ColorRow color={color} onPick={(c) => change(() => setColor(c))} />
      {error && <div className="icon-pick-error" role="alert">{error}</div>}
      <div className="icon-pick-foot">
        <button type="button" className="icon-pick-link" onClick={reset}>Voltar ao automático</button>
        <button type="button" className="icon-pick-save" onClick={save}>Salvar</button>
      </div>
    </div>
  )
}
