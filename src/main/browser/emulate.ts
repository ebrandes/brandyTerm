// The device toolbar's emulation (screen, scale, user agent, touch), over the DevTools protocol.
import { acquire, release, send } from './debugger-hub.ts'
import type { WebContents } from 'electron'
import type { DevicePreset } from '../../shared/browser-devices.ts'
import { emulationPlan, screenCommand, type CdpCommand } from '../../shared/browser-emulation.ts'

async function emulate(wc: WebContents, [method, params]: CdpCommand): Promise<void> {
  await acquire(wc, 'device')
  await send(wc, method, params)
}

/** null restores the plain desktop browser. `scale` shrinks the emulated screen into the view. */
export async function applyDevice(wc: WebContents, device: DevicePreset | null, scale: number): Promise<void> {
  const { userAgent, commands } = emulationPlan(device, process.platform, process.versions.chrome, scale)
  wc.setUserAgent(userAgent)
  // letting go drops every override at once
  if (!commands.length) await release(wc, 'device')
  for (const command of commands) await emulate(wc, command)
}

/** only the screen: what changes when the window is resized */
export async function applyScreen(wc: WebContents, device: DevicePreset, scale: number): Promise<void> {
  await emulate(wc, screenCommand(device, scale))
}
