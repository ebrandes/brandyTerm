import type { MenuItemConstructorOptions as Item } from 'electron'
import { SECTIONS } from '../shared/drawer-sections.ts'
import type { MenuCommand } from '../shared/menu-command.ts'

interface Opts {
  mac: boolean
  dev: boolean
  send(c: MenuCommand): void
}

const SEP: Item = { type: 'separator' }
/** a role item with its pt-BR label: Electron's own labels are English */
const r = (role: NonNullable<Item['role']>, label: string): Item => ({ role, label })

/** The native application menu. Accelerators live here only: the renderer listens to `menu:command`. */
export function menuTemplate({ mac, dev, send }: Opts): Item[] {
  const settings: Item = { label: 'Configurações…', accelerator: 'CmdOrCtrl+,', click: () => send({ settings: true }) }
  const app: Item[] = mac
    ? [{
        label: 'BrandyTerm',
        submenu: [
          r('about', 'Sobre o BrandyTerm'), SEP, settings, SEP, r('services', 'Serviços'), SEP,
          r('hide', 'Ocultar BrandyTerm'), r('hideOthers', 'Ocultar outros'), r('unhide', 'Mostrar tudo'), SEP, r('quit', 'Sair do BrandyTerm')
        ]
      }]
    : []
  const file: Item = {
    label: 'Arquivo',
    submenu: [
      // outside macOS Ctrl+O belongs to the terminal too: shown here, handled by the renderer
      { label: 'Abrir pasta…', accelerator: 'CmdOrCtrl+O', registerAccelerator: mac, click: () => send({ openFolder: true }) },
      { label: 'Chat geral', click: () => send({ general: true }) },
      ...(mac ? [] : [SEP, settings, SEP, r('quit', 'Sair')])
    ]
  }
  const edit: Item = {
    label: 'Editar',
    submenu: [
      r('undo', 'Desfazer'), r('redo', 'Refazer'), SEP,
      r('cut', 'Recortar'), r('copy', 'Copiar'), r('paste', 'Colar'),
      // outside macOS its Ctrl+Shift+V would paste twice in a terminal (terminal-keys already pastes on it)
      ...(mac ? [r('pasteAndMatchStyle', 'Colar sem formatação')] : []),
      r('delete', 'Apagar'), r('selectAll', 'Selecionar tudo')
    ]
  }
  const view: Item = {
    label: 'Ver',
    submenu: [
      // outside macOS Ctrl+Alt is AltGr (AltGr+1..5 types ¹²³£¢ on ABNT2): no shortcut there, the items stay
      ...SECTIONS.map((s): Item => ({
        label: s.label,
        ...(mac && s.accel ? { accelerator: s.accel } : {}),
        click: () => send({ open: s.id })
      })),
      SEP,
      // outside macOS Ctrl+B belongs to the terminal (tmux, readline): shown here, handled by the renderer
      { label: 'Mostrar/ocultar menu', accelerator: 'CmdOrCtrl+B', registerAccelerator: mac, click: () => send({ toggle: true }) },
      SEP,
      ...(dev ? [r('reload', 'Recarregar'), r('toggleDevTools', 'Ferramentas do desenvolvedor'), SEP] : []),
      r('resetZoom', 'Tamanho real'), r('zoomIn', 'Aumentar'), r('zoomOut', 'Diminuir'), SEP,
      r('togglefullscreen', 'Tela cheia')
    ]
  }
  const win: Item = { label: 'Janela', submenu: [r('minimize', 'Minimizar'), r('zoom', 'Zoom'), ...(mac ? [r('front', 'Trazer tudo para a frente')] : [])] }
  return [...app, file, edit, view, win]
}
