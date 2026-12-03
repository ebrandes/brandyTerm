// What a phone may not do even on channels other computers are allowed to call. Pure.
const DECISIONS = ['allow', 'deny']

/** The reason a call from a phone is refused, or null. A phone approves one action at a time; it never lifts approvals. */
export function phoneRefusal(channel: string, arg: unknown): string | null {
  // grants are confirmed by the device that asks: only computers have that screen in this version
  if (channel.startsWith('view:')) return 'Ver arquivos de outra máquina só no computador'
  if (channel.startsWith('agents:')) return 'Instalar ou atualizar agentes só no computador'
  if (channel === 'thread:allowAll') return '"Permitir tudo" só no computador'
  if (channel === 'thread:approve') {
    const decision = typeof arg === 'object' && arg !== null ? (arg as { decision?: unknown }).decision : undefined
    if (typeof decision !== 'string' || !DECISIONS.includes(decision)) return 'No celular só é possível permitir uma vez ou negar'
  }
  return null
}
