import { useEffect, useRef, useState } from 'react'
import type { AddAnalysis, AddReview, ScanReply } from '../../../shared/plugin-add.ts'
import { api } from '../api'
import { errorText, report } from '../notice'

export type Busy = 'analyze' | 'inspect' | 'scan' | 'install'

/** The state of one "add plugin" dialog. Closing it throws the downloaded copy away. */
export function useAddPlugin(projectId: string | undefined) {
  const [analysis, setAnalysis] = useState<AddAnalysis>()
  const [review, setReview] = useState<AddReview>()
  const [scanned, setScanned] = useState<ScanReply>()
  const [read, setRead] = useState(false)
  const [busy, setBusy] = useState<Busy>()
  const [erro, setErro] = useState<string>()
  const [done, setDone] = useState<{ id: string; aviso?: string }>()
  const token = useRef<string>()
  const closed = useRef(false)

  const drop = () => {
    if (token.current) void api.pluginAdd.cancel(token.current).catch(report)
    token.current = undefined
  }
  useEffect(() => {
    closed.current = false
    return () => {
      closed.current = true
      drop()
    }
  }, [])

  const during = async (what: Busy, work: () => Promise<void>) => {
    setBusy(what)
    setErro(undefined)
    try {
      await work()
    } catch (e) {
      setErro(errorText(e))
    }
    setBusy(undefined)
  }

  const show = (next: AddReview | undefined) => {
    setReview(next)
    setScanned(undefined)
    setRead(false)
  }

  const back = () => {
    setErro(undefined)
    if (review && analysis && analysis.items.length > 1) return show(undefined)
    drop()
    setAnalysis(undefined)
    show(undefined)
  }

  const analyze = (origin: string) =>
    during('analyze', async () => {
      const r = await api.pluginAdd.analyze({ origin })
      if (!r.ok) return setErro(r.erro)
      // closed while downloading: nothing will ever ask for this copy again
      if (closed.current) return void api.pluginAdd.cancel(r.analysis.token).catch(report)
      token.current = r.analysis.token
      setAnalysis(r.analysis)
      show(r.analysis.review)
    })

  const inspect = (key: string) =>
    during('inspect', async () => {
      const r = await api.pluginAdd.inspect({ token: analysis!.token, key })
      if (r.ok) show(r.review)
      else setErro(r.erro)
    })

  const scan = () =>
    during('scan', async () => {
      setScanned(await api.pluginAdd.scan({ token: analysis!.token, key: review!.key }))
    })

  const install = () =>
    during('install', async () => {
      const r = await api.pluginAdd.install({ token: analysis!.token, key: review!.key, confirmed: read, force: !!scanned?.blocked, projectId })
      if (!r.ok) return setErro(r.erro)
      token.current = undefined
      setDone({ id: r.id, aviso: r.aviso })
    })

  return { analysis, review, scanned, read, setRead, busy, erro, done, back, analyze, inspect, scan, install }
}
