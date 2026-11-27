// Watching the computer's internal browser: pictures coming in, taps and typing going out.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { MIRROR_TOPIC, type MirrorInput, type MirrorPush, type MirrorTabs } from '../../../shared/remote/mirror.ts'
import type { HostLink } from './link.ts'
import { inOrder, type PageSize } from './mirror-gestures.ts'
import { messageOf } from './ui.tsx'

/** titles, addresses and the back button follow the page */
const TABS_MS = 2000

export interface Frame extends PageSize { src: string }

export function useMirror(link: HostLink) {
  const [tabs, setTabs] = useState<MirrorTabs | null>(null)
  const [frame, setFrame] = useState<Frame | null>(null)
  const [error, setError] = useState('')
  /** why the picture stopped; empty while watching */
  const [ended, setEnded] = useState('')
  const [round, setRound] = useState(0)
  const online = link.status === 'online'
  const failed = useCallback((e: unknown) => setError(messageOf(e)), [])

  useEffect(() => {
    if (!online) return
    let alive = true
    setError('')
    setEnded('')
    const off = link.onPush((topic, payload) => {
      if (topic !== MIRROR_TOPIC) return
      const msg = payload as MirrorPush
      if (msg.t === 'end') {
        setFrame(null)
        return setEnded(msg.reason)
      }
      setFrame({ src: `data:image/jpeg;base64,${msg.data}`, width: msg.width, height: msg.height })
    })
    link.request<MirrorTabs>('browser:mirror-start', {})
      .then(next => { if (alive) setTabs(next) })
      .catch(e => { if (alive) setEnded(messageOf(e)) })
    const timer = window.setInterval(() => {
      link.request<MirrorTabs>('browser:mirror-tabs')
        .then(next => { if (alive) setTabs(next) })
        .catch(() => {})
    }, TABS_MS)
    return () => {
      alive = false
      off()
      window.clearInterval(timer)
      void link.request('browser:mirror-stop').catch(() => {})
    }
  }, [link, online, round])

  const send = useMemo(() => {
    const queue = inOrder<MirrorInput>(input => link.request('browser:mirror-input', input), failed)
    return (items: (MirrorInput | null)[]): void => {
      setError('')
      void queue(items.filter((i): i is MirrorInput => i !== null))
    }
  }, [link, failed])

  const activate = (tabId: number): void => {
    setFrame(null)
    setEnded('')
    link.request<MirrorTabs>('browser:mirror-activate', { tabId }).then(setTabs).catch(failed)
  }
  const nav = (action: 'back' | 'forward' | 'reload' | 'stop'): void => {
    void link.request('browser:mirror-nav', { action }).catch(failed)
  }
  const navigate = (url: string): void => {
    void link.request('browser:mirror-navigate', { url }).catch(failed)
  }

  return { tabs, frame, error, ended, online, send, activate, nav, navigate, restart: () => setRound(r => r + 1) }
}
