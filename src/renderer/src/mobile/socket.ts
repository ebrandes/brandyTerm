// A browser WebSocket as the pure Socket of shared/remote. The handshake and pairing code send right after dialing,
// so what is sent while connecting waits for the connection to open.
import type { Socket } from '../../../shared/remote/protocol.ts'

export interface WebSocketLike {
  binaryType: string
  readyState: number
  onopen: (() => void) | null
  onmessage: ((e: { data: unknown }) => void) | null
  onclose: (() => void) | null
  onerror: (() => void) | null
  send(data: Uint8Array | string): void
  close(): void
}

const CONNECTING = 0
const OPEN = 1

export type MakeWebSocket = (url: string) => WebSocketLike

const browserSocket: MakeWebSocket = url => new WebSocket(url) as unknown as WebSocketLike

export function webSocket(address: string, make: MakeWebSocket = browserSocket): Socket {
  const ws = make(`ws://${address}/`)
  ws.binaryType = 'arraybuffer'
  const waiting: (Uint8Array | string)[] = []
  const early: (Uint8Array | string)[] = []
  let onMsg: ((d: Uint8Array | string) => void) | null = null
  let onClose: (() => void) | null = null
  let closed = false
  ws.onopen = () => {
    for (const d of waiting.splice(0)) ws.send(d)
  }
  ws.onmessage = e => {
    const data = typeof e.data === 'string' ? e.data : new Uint8Array(e.data as ArrayBuffer)
    if (onMsg) onMsg(data)
    else early.push(data)
  }
  ws.onerror = () => { /* onclose follows */ }
  ws.onclose = () => {
    if (closed) return
    closed = true
    onClose?.()
  }
  return {
    send(data) {
      if (ws.readyState === CONNECTING) waiting.push(data)
      else if (ws.readyState === OPEN) ws.send(data)
      else throw new Error('socket fechado')
    },
    onMessage(cb) {
      onMsg = cb
      while (early.length && onMsg === cb) cb(early.shift()!)
    },
    onClose(cb) {
      onClose = cb
      if (closed) cb()
    },
    close() {
      waiting.length = 0
      ws.close()
    }
  }
}
