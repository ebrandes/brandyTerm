// Does the coordinator's text match what its JSON actually does? A reply that says it delegated, with
// every action list empty, leaves the user waiting for work that never started.
// Heuristic on purpose (pt-BR and English); when in doubt it does not fire.
import type { Plan } from './coordinator.ts'

/** word edges that work with accented letters, which \b does not */
const words = (source: string): RegExp => new RegExp(`(?<![\\p{L}])(?:${source})(?![\\p{L}])`, 'iu')

const CLAIMS = [
  // done
  words('abri|disparei|deleguei|repassei|retomei|fui perguntar'),
  words('criei(?=.*thread)|iniciei(?=.*thread)|lancei(?=.*thread)'),
  // about to
  words('vou (?:abrir|disparar|delegar|repassar|retomar)|vou (?:criar|iniciar|lançar)(?=.*thread)'),
  words('(?:estou|já|agora) (?:abrindo|disparando|delegando|repassando|retomando)'),
  /^\W*(?:abrindo|disparando|delegando|repassando|retomando)(?!\p{L})/iu,
  // "assim que X, eu abro" / "que eu abro agora"
  words('(?:assim que|quando|depois que|em seguida|agora|já).*(?:abro|disparo|delego)'),
  words('(?:abro|disparo|delego) (?:agora|já|em seguida)'),
  // English
  words("I(?:'ve| have| just)? (?:opened|delegated|dispatched|spawned)"),
  words("I(?:'ve| have| just)? (?:started|launched|created)(?=.*thread)"),
  words("(?:I'll|I will|I'm going to) (?:open|delegate|dispatch|spawn)|(?:I'll|I will) (?:start|launch|create)(?=.*thread)"),
  words("I'm (?:opening|delegating|dispatching|spawning)")
]

const NOT_A_CLAIM = [
  // offers and conditions that wait for the user
  words('(?:se|caso) (?:quiser|você|voce|preferir|precisar)'),
  words('(?:quando|assim que|depois que|basta) (?:você|voce)'),
  words('posso|poderia|quer que|peça|peca|sempre que|me (?:diga|avise|confirme)|com (?:o )?seu ok'),
  words('if you|want me to|I can|let me know'),
  // negations (only right before the verb) and earlier turns
  words('(?:não|nao|nem|nunca) (?:\\p{L}+ ){0,2}?(?:abri|abro|disparei|disparo|deleguei|delego|repassei|retomei|criei|iniciei|lancei|vou|estou|fui)'),
  words('nenhuma thread|mais cedo|ontem|anteriormente|na resposta anterior|no pedido anterior')
]

/** quoted text and code are mentions, not claims */
const unquoted = (text: string): string => text.replace(/`[^`]*`|"[^"\n]*"|“[^”\n]*”/g, ' ')

const sentences = (text: string): string[] => unquoted(text).split(/(?<=[.!?;:])\s+|\n+/)

export function promisesAction(reply: string): boolean {
  return sentences(reply).some(
    (s) => !s.trim().endsWith('?') && CLAIMS.some((re) => re.test(s.replace(/\*/g, '').trim())) && !NOT_A_CLAIM.some((re) => re.test(s))
  )
}

export function hasAction(plan: Plan): boolean {
  return [plan.tasks, plan.answers, plan.ask, plan.resume, plan.forward ?? []].some((list) => list.length > 0)
}

/** says it acts, does nothing */
export function unbacked(plan: Plan): boolean {
  return !hasAction(plan) && promisesAction(plan.reply)
}

const YES = /^\W*(?:sim|pode|isso|ok|okay|claro|bora|manda|continua|segue|confirmo|confirmado|quero|yes|sure|go ahead)(?!\p{L})/iu
const BUT = words('não|nao|mas|obrigad[oa]|antes|depois|but|thanks')
const OFFER = words('se quiser|quer|posso|prefere|deseja|devo|want me|should I|shall I')

/** a short yes to a proposal of the coordinator that was about threads: it asks for threads now */
export function confirmsProposal(userText: string, proposal: string | undefined): boolean {
  const said = userText.trim()
  if (!proposal || said.length > 120 || said.includes('?') || !YES.test(said) || BUT.test(said)) return false
  return unquoted(proposal)
    .split(/(?<=[.!?])\s+|\n+/)
    .some((s) => /threads?/i.test(s) && (s.trim().endsWith('?') || OFFER.test(s)))
}
