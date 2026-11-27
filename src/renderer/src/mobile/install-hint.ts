// How to put the page on the home screen. Over plain HTTP no browser offers to install it by itself.
export function installHint(userAgent: string, standalone: boolean): string | null {
  if (standalone) return null
  if (/iPhone|iPad/.test(userAgent)) {
    return 'Para instalar: no Safari, toque em Compartilhar e em “Adicionar à Tela de Início”. O app instalado ' +
      'não herda este pareamento: abra-o e toque em “Parear com código”.'
  }
  if (/Android/.test(userAgent)) {
    return 'No Chrome, o menu ⋮ tem “Adicionar à tela inicial”. Como a conexão é HTTP, o Android cria um atalho ' +
      'que abre no navegador, sem instalar como app.'
  }
  return null
}

export const isStandalone = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
