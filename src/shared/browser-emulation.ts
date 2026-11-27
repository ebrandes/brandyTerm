// What the device toolbar sends over the DevTools protocol for each choice. Pure.
import { desktopUserAgent, userAgentFor, type DevicePreset, type UaKind } from './browser-devices.ts'

export type CdpCommand = [method: string, params: Record<string, unknown>]

export interface EmulationPlan {
  userAgent: string
  /** empty: no emulation at all (the debugger is detached, which drops every override) */
  commands: CdpCommand[]
}

const MODEL: Partial<Record<UaKind, string>> = { pixel: 'Pixel 7', galaxy: 'SM-S911B', 'galaxy-tab': 'SM-X700', android: 'K' }
/** navigator.platform; a desktop identity keeps the computer's own */
const NAV_PLATFORM: Partial<Record<UaKind, string>> = {
  iphone: 'iPhone', ipad: 'iPad', pixel: 'Linux armv8l', galaxy: 'Linux armv8l', 'galaxy-tab': 'Linux armv8l', android: 'Linux armv8l'
}

/** the client hints (navigator.userAgentData) that go with the emulated user agent */
function hints(d: DevicePreset, platform: string, chrome: string) {
  const major = chrome.split('.')[0]
  const model = MODEL[d.ua]
  const apple = d.ua === 'iphone' || d.ua === 'ipad'
  const brands = apple ? [] : [{ brand: 'Chromium', version: major }, { brand: 'Google Chrome', version: major }]
  const name = model ? 'Android' : apple ? 'iOS'
    : platform === 'win32' ? 'Windows' : platform === 'darwin' ? 'macOS' : 'Linux'
  return {
    brands, platform: name, platformVersion: model ? '13.0.0' : '', architecture: '', model: model ?? '',
    mobile: d.touch && d.ua !== 'ipad' && d.ua !== 'galaxy-tab'
  }
}

/** the screen alone, which is all that changes when the window is resized. `scale` only shrinks what is shown. */
export function screenCommand(d: DevicePreset, scale: number): CdpCommand {
  const landscape = d.width > d.height
  return ['Emulation.setDeviceMetricsOverride', {
    width: d.width, height: d.height, deviceScaleFactor: d.dpr, mobile: d.touch, scale,
    screenWidth: d.width, screenHeight: d.height,
    // otherwise the native view is resized to width x height, over its bounds, and the shrunk page looks cut off
    dontSetVisibleSize: true,
    screenOrientation: landscape ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 }
  }]
}

export function emulationPlan(d: DevicePreset | null, platform: string, chrome: string, scale: number): EmulationPlan {
  if (!d) return { userAgent: desktopUserAgent(platform, chrome), commands: [] }
  const userAgent = userAgentFor(d.ua, platform, chrome)
  const navPlatform = NAV_PLATFORM[d.ua]
  return {
    userAgent,
    commands: [
      ['Emulation.setUserAgentOverride', {
        userAgent, userAgentMetadata: hints(d, platform, chrome), ...(navPlatform ? { platform: navPlatform } : {})
      }],
      screenCommand(d, scale),
      ['Emulation.setTouchEmulationEnabled', d.touch ? { enabled: true, maxTouchPoints: 5 } : { enabled: false }],
      ['Emulation.setEmitTouchEventsForMouse', { enabled: d.touch, configuration: d.touch ? 'mobile' : 'desktop' }]
    ]
  }
}

/** what a site sees of the device besides its size: when it changes, the page has to load again */
export function identityOf(d: DevicePreset | null): string {
  return d ? `${d.ua}:${d.touch}` : 'off'
}
