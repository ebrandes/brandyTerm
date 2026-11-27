// Waiting without hanging: every wait of the browser tools has a deadline and gives up when the call is cancelled.
import type { WebContents } from 'electron'
import { CALL_CANCELLED } from '../connectors/gateway-protocol.ts'

export const LOAD_TIMEOUT_MS = 30_000

/** the promise, unless the deadline passes or the call is cancelled first */
export function within<T>(work: Promise<T>, ms: number, signal: AbortSignal, late = 'A página não respondeu a tempo.'): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error(CALL_CANCELLED))
    const done = (): void => {
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
    }
    const onAbort = (): void => {
      done()
      reject(new Error(CALL_CANCELLED))
    }
    const timer = setTimeout(() => {
      done()
      reject(new Error(late))
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
    work.then(
      (v) => {
        done()
        resolve(v)
      },
      (e: unknown) => {
        done()
        reject(e instanceof Error ? e : new Error(String(e)))
      }
    )
  })
}

export function pause(ms: number, signal: AbortSignal): Promise<void> {
  return within(new Promise((r) => setTimeout(r, ms)), ms + 1000, signal)
}

/** polls until the check holds; false when the time is up */
export async function until(check: () => boolean | Promise<boolean>, ms: number, signal: AbortSignal, every = 100): Promise<boolean> {
  const end = Date.now() + ms
  for (;;) {
    if (await check()) return true
    if (Date.now() >= end) return false
    await pause(every, signal)
  }
}

/** true when the page stopped loading in time */
export function loaded(wc: WebContents, ms: number, signal: AbortSignal): Promise<boolean> {
  return until(() => wc.isDestroyed() || !wc.isLoading(), ms, signal)
}
