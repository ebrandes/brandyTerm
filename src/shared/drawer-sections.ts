// The drawer's sections: one list for the renderer (drawer, rail) and for the main process (native menu). No DOM/Electron.
export type SectionId = 'agentes' | 'conectores' | 'skills' | 'plugins' | 'ferramentas' | 'fila' | 'arquivados' | 'remoto' | 'conta'

export interface Section {
  id: SectionId
  label: string
  group: 'Catálogo' | 'Trabalho' | 'Sistema'
  /** Electron accelerator for the native menu */
  accel?: string
}

export const SECTIONS: Section[] = [
  { id: 'agentes', label: 'Agentes', group: 'Catálogo', accel: 'Alt+CmdOrCtrl+1' },
  { id: 'conectores', label: 'Conectores', group: 'Catálogo', accel: 'Alt+CmdOrCtrl+2' },
  { id: 'skills', label: 'Skills', group: 'Catálogo', accel: 'Alt+CmdOrCtrl+3' },
  { id: 'plugins', label: 'Plugins', group: 'Catálogo', accel: 'Alt+CmdOrCtrl+4' },
  { id: 'ferramentas', label: 'Ferramentas', group: 'Catálogo', accel: 'Alt+CmdOrCtrl+5' },
  { id: 'fila', label: 'Fila de aplicar', group: 'Trabalho' },
  { id: 'arquivados', label: 'Arquivados', group: 'Trabalho' },
  { id: 'remoto', label: 'Acesso remoto', group: 'Sistema' },
  { id: 'conta', label: 'Conta e uso', group: 'Sistema' }
]

export const isSection = (x: unknown): x is SectionId => SECTIONS.some((s) => s.id === x)
