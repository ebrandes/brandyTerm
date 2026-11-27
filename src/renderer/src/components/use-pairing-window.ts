// This machine accepts one pairing code at a time, for 2 minutes. Shared by the computer and the phone buttons.
import { useEffect, useRef, useState } from 'react'
import { PAIRING_SECONDS, secondsLeft } from '../machine-groups'
import { api } from '../api'
import { errorText } from '../notice'

/** hides the code on screen when another one replaces it (the old one stops working) */
let forgetShown: (() => void) | undefined

export function usePairingWindow<T>(open: () => Promise<T>) {
  const [shown, setShown] = useState<T>()
  const [left, setLeft] = useState(0)
  const [error, setError] = useState<string>()
  const mine = useRef<() => void>()

  const forget = () => {
    mine.current = undefined
    setShown(undefined)
  }
  const close = () => {
    if (!mine.current) return
    if (forgetShown === mine.current) {
      forgetShown = undefined
      void api.remote.closePairing().catch(() => {})
    }
    forget()
  }
  useEffect(() => close, [])
  useEffect(() => {
    if (!shown) return
    const expiresAt = Date.now() + PAIRING_SECONDS * 1000
    const tick = () => {
      const s = secondsLeft(expiresAt, Date.now())
      setLeft(s)
      if (s === 0) close()
    }
    tick()
    const t = setInterval(tick, 500)
    return () => clearInterval(t)
  }, [shown])

  const start = async () => {
    setError(undefined)
    try {
      const next = await open()
      forgetShown?.()
      forgetShown = mine.current = () => forget()
      setShown(() => next)
    } catch (e) {
      setError(errorText(e))
    }
  }
  return { shown, left, error, start, cancel: close }
}
