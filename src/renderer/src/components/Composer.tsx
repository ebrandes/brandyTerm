import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { FileText, ImagePlus, Paperclip, PenLine, X } from 'lucide-react'
import type { SlashCommand } from '../types'
import { filesOf, formatSize, type PendingFile } from '../attach'
import { ImageMarkup } from './ImageMarkup'
import { SlashMenu, matchCommands } from './SlashMenu'
import { MentionMenu } from './MentionMenu'
import { CommandPanel, PanelAddDialog, type PanelContext } from './CommandPanel'
import { panelOfSuggestion, parsePanelCommand, withPanelCommands, type PanelKind } from '../../../shared/panel-commands'
import { useMention } from '../mention'
import { api } from '../api'
import { useEscCancel, type StopTarget } from '../use-esc-cancel'
import { sendMode } from '../send-mode'
import { SendButton } from './SendButton'
import './attach.css'

interface Props {
  projectId: string
  target: string
  draft: string
  onDraft: (text: string) => void
  files: PendingFile[]
  onAddFiles: (files: File[]) => void
  onRemoveFile: (key: string) => void
  onMarked: (key: string, blob: Blob, marks: NonNullable<PendingFile['marks']>, original: Blob) => void
  sending: boolean
  error?: string
  onSend: () => void
  /** the owning machine is unreachable: the box is locked and shows this instead of the placeholder */
  offline?: string
  /** the model selector of this box */
  picker?: ReactNode
  /** the run this box talks to, a thread or the coordinator: the stop button, or Esc twice, cancels it */
  stop?: StopTarget
  /** enables "/plugins", "/skills" and "/mcps": a window listing what is at hand, nothing is sent */
  panels?: PanelContext
}

/** Message box: Enter sends, Shift+Enter breaks the line, paste/drop files, "/" opens the command menu, "@" the file menu. */
export function Composer({ projectId, target, draft, onDraft, files, onAddFiles, onRemoveFile, onMarked, sending, error, onSend, offline, picker, stop, panels }: Props) {
  const box = useRef<HTMLTextAreaElement>(null)
  const anyFile = useRef<HTMLInputElement>(null)
  const imageFile = useRef<HTMLInputElement>(null)
  const [commands, setCommands] = useState<SlashCommand[]>([])
  const [pick, setPick] = useState(0)
  const [menuOff, setMenuOff] = useState(false)
  const [marking, setMarking] = useState<string | null>(null)
  const mention = useMention(projectId, draft, onDraft, box)
  // tied to the box it was opened in: switching thread or project closes it
  const boxKey = `${projectId}|${panels?.threadId ?? ''}`
  const [opened, setOpened] = useState<{ kind: PanelKind; at: string } | null>(null)
  const panel = opened?.at === boxKey && !draft ? opened.kind : null
  const [adding, setAdding] = useState<PanelKind | null>(null)

  // the menu is open while the first word is a "/command" being typed
  const query = /^\/([\w:.-]*)$/.exec(draft)?.[1]
  const typing = query !== undefined
  // re-read on every menu open and when skills or plugins change: /skills stays current with the panel open
  const installed = panels?.source.userPlugins
  const projectSkills = panels?.source.projectSkills?.[projectId]
  useEffect(() => {
    let alive = true
    void api.listCommands(projectId).then((c) => alive && setCommands(c))
    return () => {
      alive = false
    }
  }, [projectId, typing, installed, projectSkills])

  const withPanels = !!panels
  const offered = useMemo(() => (withPanels ? withPanelCommands(commands) : commands), [commands, withPanels])
  const matches = useMemo(() => (query === undefined ? [] : matchCommands(offered, query)), [offered, query])
  const menuOpen = query !== undefined && !menuOff && matches.length > 0
  const mentionOpen = mention.open && !menuOpen // one menu at a time
  useEffect(() => {
    setPick(0)
    setMenuOff(false)
  }, [query])

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [draft])

  const mode = sendMode({ stoppable: !!stop, draft, files: files.length })
  // the menus and the window own Esc while open, and a draft being typed is never next to a cancel
  const esc = useEscCancel(mode === 'stop' && !menuOpen && !mentionOpen && !panel ? stop : undefined)

  const complete = (c: SlashCommand) => {
    onDraft(`/${c.name} `)
    box.current?.focus()
  }
  const openPanel = (kind: PanelKind) => {
    onDraft('')
    setOpened({ kind, at: boxKey })
    box.current?.focus()
  }
  const choose = (c: SlashCommand) => {
    const kind = panels && panelOfSuggestion(c)
    if (kind) openPanel(kind)
    else complete(c)
  }
  const canSend = !offline && !sending && (!!draft.trim() || files.length > 0)
  // every way of sending goes through here, so a window command never reaches the model
  const submit = () => {
    const kind = panels && parsePanelCommand(draft)
    if (kind) openPanel(kind)
    else if (canSend) onSend()
  }

  const key = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionOpen && mention.onKey(e)) return
    if (menuOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const n = matches.length
        setPick((i) => (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n)
        return
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && matches[pick] && `/${matches[pick].name}` !== draft.trim())) {
        e.preventDefault()
        return e.key === 'Tab' ? complete(matches[pick]) : choose(matches[pick])
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        return setMenuOff(true)
      }
    }
    if (esc.onKey(e)) return
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  const marked = files.find((f) => f.key === marking)
  const picked = (e: React.ChangeEvent<HTMLInputElement>) => {
    onAddFiles([...(e.target.files ?? [])])
    e.target.value = ''
  }

  return (
    <div className="composer-wrap">
      {menuOpen && <SlashMenu items={matches} active={pick} onHover={setPick} onPick={choose} />}
      {panel && panels && (
        <CommandPanel
          {...panels}
          kind={panel}
          commands={commands}
          onClose={() => setOpened(null)}
          onAdd={() => {
            setOpened(null)
            setAdding(panel)
          }}
        />
      )}
      {adding && <PanelAddDialog kind={adding} projectId={projectId} onClose={() => setAdding(null)} />}
      {mentionOpen && <MentionMenu items={mention.items} active={mention.pick} onHover={mention.setPick} onPick={mention.insert} />}
      {files.length > 0 && (
        <div className="tray" aria-label="Anexos">
          {files.map((f) =>
            f.image ? (
              <div key={f.key} className="tray-img">
                <button className="tray-thumb" onClick={() => setMarking(f.key)} title="Marcar a imagem">
                  <img src={f.url} alt={f.name} />
                  <span className="tray-mark">
                    <PenLine size={12} /> {f.marks?.length ? `${f.marks.length} marca${f.marks.length > 1 ? 's' : ''}` : 'Marcar'}
                  </span>
                </button>
                <button className="tray-x" onClick={() => onRemoveFile(f.key)} aria-label={`Remover ${f.name}`}>
                  <X size={11} />
                </button>
              </div>
            ) : (
              <div key={f.key} className="tray-file" title={f.name}>
                <FileText size={15} />
                <span className="tray-name">{f.name}</span>
                <span className="tray-size">{formatSize(f.blob.size)}</span>
                <button className="tray-x inline" onClick={() => onRemoveFile(f.key)} aria-label={`Remover ${f.name}`}>
                  <X size={11} />
                </button>
              </div>
            )
          )}
        </div>
      )}
      <form
        className={`composer${offline ? ' offline' : ''}`}
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <textarea
          ref={box}
          rows={1}
          disabled={!!offline}
          value={draft}
          onChange={(e) => {
            setOpened(null)
            onDraft(e.target.value)
            mention.sync(e)
          }}
          onSelect={mention.sync}
          onKeyDown={key}
          onPaste={(e) => {
            const f = filesOf(e.clipboardData)
            if (!f.length) return
            e.preventDefault()
            onAddFiles(f)
          }}
          placeholder={offline ?? `Fale com ${target}… (/ comandos, @ arquivos)`}
          aria-label={`Mensagem para ${target}`}
        />
        <input ref={anyFile} type="file" multiple hidden onChange={picked} />
        <input ref={imageFile} type="file" accept="image/*" multiple hidden onChange={picked} />
        {picker}
        <button type="button" className="icon-btn" aria-label="Anexar arquivo" title="Anexar arquivo" disabled={!!offline} onClick={() => anyFile.current?.click()}>
          <Paperclip size={16} />
        </button>
        <button type="button" className="icon-btn" aria-label="Anexar imagem" title="Anexar imagem (ou cole com ⌘V)" disabled={!!offline} onClick={() => imageFile.current?.click()}>
          <ImagePlus size={16} />
        </button>
        <SendButton mode={mode} sending={sending} canSend={canSend} onStop={stop?.run} />
      </form>
      {error && <div className="composer-error">{error}</div>}
      {esc.armed && (
        <div className="composer-hint" role="status">
          Esc de novo para cancelar {stop?.label ?? 'a thread'}
        </div>
      )}
      {marked && (
        <ImageMarkup
          item={marked}
          onCancel={() => setMarking(null)}
          onDone={(blob, marks, original) => {
            onMarked(marked.key, blob, marks, original)
            setMarking(null)
          }}
        />
      )}
    </div>
  )
}
