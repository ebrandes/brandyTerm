import type { SettingsImportResult } from '../../shared/types.ts'

/** the texts of the settings window that change from one system to the other */
export function platformTexts(platform: string) {
  const mac = platform === 'darwin'
  const lid = mac
    ? 'Com a tampa do MacBook fechada, ele ainda dorme se não houver monitor externo'
    : 'Fechar a tampa do notebook ainda segue as opções de energia do Windows'
  const blocked = mac
    ? 'Se nada aparecer, libere em Ajustes do Sistema > Notificações (rodando do código, o app aparece como Electron)'
    : 'Se nada aparecer, confira Configurações > Sistema > Notificações e o modo Não incomodar do Windows'
  return {
    keepAwake: `Enquanto uma thread ou o coordenador estiver trabalhando, o computador não entra em repouso. ${lid}`,
    notifications: `Avisa quando uma thread ou o coordenador termina, falha ou espera você, se você não estiver olhando para ela. ${blocked}`,
    settingsPath: mac
      ? '~/Library/Application Support/brandyterm/settings.json'
      : '%APPDATA%\\brandyterm\\settings.json',
  }
}

/** what to say after an import; empty when the user just closed the dialog */
export function importSummary(r: SettingsImportResult): string {
  if (!r.ok) return r.error ?? ''
  const parts = [`Aplicadas: ${r.applied.length}.`]
  if (r.ignored.length) parts.push(`Ignoradas (desconhecidas): ${r.ignored.join(', ')}.`)
  if (r.invalid.length) parts.push(`Com valor inválido: ${r.invalid.join(', ')}.`)
  return parts.join(' ')
}
