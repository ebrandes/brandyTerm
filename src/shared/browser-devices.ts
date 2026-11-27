// Screen presets of the internal browser's device toolbar, and the math around them. Pure.
import type { BrowserDeviceChoice, BrowserRect } from './browser-types.ts'

export type UaKind = 'iphone' | 'ipad' | 'pixel' | 'galaxy' | 'galaxy-tab' | 'android' | 'desktop'

export interface DevicePreset {
  id: string
  label: string
  width: number
  height: number
  dpr: number
  ua: UaKind
  touch: boolean
}

const phone = (id: string, label: string, width: number, height: number, dpr: number, ua: UaKind): DevicePreset =>
  ({ id, label, width, height, dpr, ua, touch: true })
const desktop = (width: number, height: number): DevicePreset =>
  ({ id: `desktop-${width}`, label: `Desktop ${width}`, width, height, dpr: 1, ua: 'desktop', touch: false })

export const DEVICE_PRESETS: readonly DevicePreset[] = [
  phone('iphone-se', 'iPhone SE', 375, 667, 2, 'iphone'),
  phone('iphone-14', 'iPhone 14', 390, 844, 3, 'iphone'),
  phone('iphone-15-pro-max', 'iPhone 15 Pro Max', 430, 932, 3, 'iphone'),
  phone('pixel-7', 'Pixel 7', 412, 915, 2.625, 'pixel'),
  phone('galaxy-s23', 'Galaxy S23', 360, 780, 3, 'galaxy'),
  phone('ipad-mini', 'iPad Mini', 768, 1024, 2, 'ipad'),
  phone('ipad-air', 'iPad Air', 820, 1180, 2, 'ipad'),
  phone('galaxy-tab-s8', 'Galaxy Tab S8', 800, 1280, 2, 'galaxy-tab'),
  desktop(1280, 720),
  desktop(1440, 900),
  desktop(1920, 1080)
]

export const RESPONSIVE = 'responsive'
const MIN_SIDE = 200
const MAX_SIDE = 4096

export const presetOf = (id: string): DevicePreset | undefined => DEVICE_PRESETS.find((d) => d.id === id)

export const clampSide = (n: number): number =>
  Number.isFinite(n) ? Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(n))) : MIN_SIDE

/** what actually gets emulated. A free size is a phone-like viewport, or a desktop window if asked. */
export function resolveDevice(choice: BrowserDeviceChoice): DevicePreset {
  const size = { width: clampSide(choice.width), height: clampSide(choice.height) }
  const preset = presetOf(choice.id)
  // a preset's own size may arrive swapped (rotated)
  if (preset) return { ...preset, ...size }
  const mobile = choice.mobile !== false
  // dpr 0 keeps this screen's own
  return { id: RESPONSIVE, label: 'Responsivo', ...size, dpr: 0, ua: mobile ? 'android' : 'desktop', touch: mobile }
}

/** the choice as it is kept: valid sizes, and the mobile flag only where it means something */
export function normalizeChoice(choice: BrowserDeviceChoice): BrowserDeviceChoice {
  const { id, width, height, touch } = resolveDevice(choice)
  return id === RESPONSIVE ? { id, width, height, mobile: touch } : { id, width, height }
}

export const rotate = (choice: BrowserDeviceChoice): BrowserDeviceChoice =>
  ({ ...choice, width: choice.height, height: choice.width })

const mozilla = (os: string, rest: string): string => `Mozilla/5.0 (${os}) AppleWebKit/${rest}`

/** the browser's own identity: Chrome's, without the app and Electron tokens that some sign-ins refuse */
export function desktopUserAgent(platform: string, chrome: string): string {
  const os = platform === 'win32' ? 'Windows NT 10.0; Win64; x64'
    : platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : 'X11; Linux x86_64'
  return mozilla(os, `537.36 (KHTML, like Gecko) Chrome/${chrome.split('.')[0]}.0.0.0 Safari/537.36`)
}

export function userAgentFor(kind: UaKind, platform: string, chrome: string): string {
  const major = `${chrome.split('.')[0]}.0.0.0`
  const ios = (device: string) =>
    mozilla(device, '605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
  const android = (model: string, mobile: boolean) =>
    mozilla(`Linux; Android 13; ${model}`, `537.36 (KHTML, like Gecko) Chrome/${major} ${mobile ? 'Mobile ' : ''}Safari/537.36`)
  switch (kind) {
    case 'iphone': return ios('iPhone; CPU iPhone OS 17_0 like Mac OS X')
    case 'ipad': return ios('iPad; CPU OS 17_0 like Mac OS X')
    case 'pixel': return android('Pixel 7', true)
    case 'galaxy': return android('SM-S911B', true)
    case 'galaxy-tab': return android('SM-X700', false)
    // Chrome's own reduced identity on Android, for free sizes
    case 'android': return android('K', true)
    default: return desktopUserAgent(platform, chrome)
  }
}

/** where the page goes inside the stage: all of it, or the device centered and shrunk to fit */
export function fitDevice(stage: BrowserRect, device: { width: number; height: number } | null): { bounds: BrowserRect; scale: number } {
  const round = (r: BrowserRect): BrowserRect =>
    ({ x: Math.round(r.x), y: Math.round(r.y), width: Math.max(0, Math.round(r.width)), height: Math.max(0, Math.round(r.height)) })
  if (!device) return { bounds: round(stage), scale: 1 }
  const scale = Math.max(0.05, Math.min(1, stage.width / device.width, stage.height / device.height))
  const width = device.width * scale
  const height = device.height * scale
  return { bounds: round({ x: stage.x + (stage.width - width) / 2, y: stage.y, width, height }), scale }
}

/** what was typed in the address bar: a URL, a host, or else a search. Only web pages open. */
export function toAddress(input: string): string | null {
  const text = input.trim()
  if (!text) return null
  if (text === 'about:blank') return text
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?([/?#]|$)/i.test(text)
  if (local) return `http://${text}`
  if (/^https?:\/\//i.test(text)) return URL.canParse(text) ? new URL(text).href : null
  // another scheme (file:, javascript:, data:) never loads; "host:8080" is not a scheme
  if (/^[a-z][a-z0-9+.-]*:(?!\d+([/?#]|$))/i.test(text)) return null
  if (!/\s/.test(text) && /^[^/?#]+\.[^/?#.]{2,}([/?#:]|$)/.test(text) && URL.canParse(`https://${text}`)) return `https://${text}`
  return `https://www.google.com/search?q=${encodeURIComponent(text)}`
}

export const isWebUrl = (url: string): boolean => url === 'about:blank' || /^https?:\/\//i.test(url)
