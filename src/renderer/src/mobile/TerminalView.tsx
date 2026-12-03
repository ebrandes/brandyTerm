// A shell of this phone's own in the project folder, on the computer. Leaving the screen keeps it running.
import { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import type { Project } from '../../../shared/types.ts'
import { readVar } from '../themes/read-var.ts'
import { remeasureOnFont } from '../fonts/load.ts'
import { terminalTheme } from '../themes/terminal-theme.ts'
import type { HostLink } from './link.ts'
import { Header, Offline, messageOf } from './ui.tsx'
import { phoneTheme } from './use-phone-theme.ts'

/** keys the phone keyboard doesn't have */
const KEYS = [
  ['Esc', '\x1b'], ['Tab', '\t'], ['Ctrl+C', '\x03'], ['↑', '\x1b[A'], ['↓', '\x1b[B'], ['←', '\x1b[D'], ['→', '\x1b[C']
] as const

const REFUSED = 'O computador não liberou o terminal para este celular. Ligue “Terminal” para ele em Acesso remoto.'

export function TerminalView({ link, project, onBack }: { link: HostLink; project: Project; onBack: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const term = useRef<Terminal | null>(null)
  const [error, setError] = useState('')
  const [ended, setEnded] = useState(false)
  /** grows to open a new shell after one ended */
  const [round, setRound] = useState(0)
  const id = project.id
  const online = link.status === 'online'
  const write = (data: string): void => {
    void link.request('term:write', { id, data }).catch(e => setError(messageOf(e)))
  }

  useEffect(() => {
    const t = new Terminal({
      fontSize: 12, cursorBlink: true, scrollback: 2000, fontFamily: readVar('--mono'), theme: terminalTheme(readVar)
    })
    const offTheme = phoneTheme.subscribe(() => { t.options.theme = terminalTheme(readVar) })
    const fit = new FitAddon()
    t.loadAddon(fit)
    t.open(box.current!)
    fit.fit()
    remeasureOnFont(t, () => { if (t.element?.isConnected) fit.fit() })
    term.current = t
    const ro = new ResizeObserver(() => fit.fit())
    ro.observe(box.current!)
    return () => {
      ro.disconnect()
      offTheme()
      term.current = null
      t.dispose()
    }
  }, [])

  useEffect(() => {
    const t = term.current
    if (!t || !online) return
    setError('')
    setEnded(false)
    // the computer replays the recent output of a shell that is already open
    t.reset()
    const input = t.onData(write)
    const resize = t.onResize(({ cols, rows }) => void link.request('term:resize', { id, cols, rows }).catch(() => {}))
    const off = link.onPush((topic, payload) => {
      const p = payload as { id?: string; data?: string; exitCode?: number } | null
      if (p?.id !== id) return
      if (topic === 'term:data') t.write(p.data ?? '')
      if (topic === 'term:exit') {
        t.write(`\r\n[shell encerrado, código ${p.exitCode}]\r\n`)
        setEnded(true)
      }
    })
    link.request<boolean>('term:open', { id, cols: t.cols, rows: t.rows })
      .then(ok => { if (!ok) setError(REFUSED) })
      .catch(e => setError(messageOf(e)))
    return () => {
      off()
      input.dispose()
      resize.dispose()
    }
  }, [link, id, online, round])

  const kill = (): void => {
    if (!window.confirm('Encerrar este shell? O que estiver rodando nele será parado.')) return
    void link.request('term:kill', id)
      .then(() => setEnded(true))
      .catch(e => setError(messageOf(e)))
  }

  return (
    <>
      <Header title="Terminal" sub={`${project.name} · shell deste celular`} onBack={onBack}>
        {ended
          ? <button className="m-btn small" onClick={() => setRound(round + 1)}>Reabrir</button>
          : <button className="m-btn small danger" disabled={!online} onClick={kill}>Encerrar</button>}
      </Header>
      <Offline link={link} />
      {error && <p className="m-error m-pad">{error}</p>}
      <div className="m-term" ref={box} />
      <div className="m-keys">
        {KEYS.map(([label, data]) => (
          <button key={label} onPointerDown={e => e.preventDefault()} onClick={() => write(data)}>{label}</button>
        ))}
      </div>
    </>
  )
}
