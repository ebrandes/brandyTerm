// Pairing from the phone: the QR link plus the typed characters for the first computer, or the whole 16-character
// code for another one found on the network.
import { pairWithHost } from '../../../main/remote/host-pair-client.ts'
import { toB64 } from '../../../shared/remote/crypto.ts'
import { joinCode, type PhoneLink } from '../../../shared/remote/phone-link.ts'
import type { Socket } from '../../../shared/remote/protocol.ts'
import type { Identity } from './identity.ts'
import type { SavedHost } from './hosts-store.ts'
import { webSocket } from './socket.ts'

const REASONS: Record<string, string> = {
  'código inválido': 'Código incompleto ou inválido',
  'sem resposta': 'O computador não respondeu. Confira se o celular está na mesma rede.',
  'conexão encerrada': 'Não foi possível conectar. Confira a rede e se o acesso remoto está ligado.',
  'pareamento fechado': 'O código expirou. Gere outro no computador.',
  'resposta do host não confere': 'O computador que respondeu não é o do código. Nada foi pareado.'
}

export const pairError = (e: unknown): string => {
  const text = e instanceof Error ? e.message : String(e)
  return REASONS[text] ?? text
}

export type Dial = (address: string) => Socket

async function pairAt(id: Identity, address: string, code: string, dial: Dial) {
  const found = await pairWithHost({
    dial, ownPub: id.key.pub, me: id.me,
    setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: h => clearTimeout(h as ReturnType<typeof setTimeout>)
  }, address, code)
  return { pub: found.pub, address, machine: found.machine }
}

/** the computer that showed the QR: its key must be the one in the link */
export async function pairFromLink(
  id: Identity, link: PhoneLink, typed: string, address: string, dial: Dial = webSocket
): Promise<SavedHost> {
  const code = joinCode(link.qr, typed)
  if (!code) throw new Error('código inválido')
  const host = await pairAt(id, address, code, dial)
  if (host.pub !== toB64(link.hpub)) throw new Error('resposta do host não confere')
  return host
}

export const pairByCode = (id: Identity, address: string, code: string, dial: Dial = webSocket): Promise<SavedHost> =>
  pairAt(id, address, code.trim(), dial)
