import { BROWSER_TOOL_NAMES } from '../connectors/browser-tools.ts'
import { APP_TOOLS, GATEWAY_TOOL_NAMES, TOOLS } from '../connectors/gateway-protocol.ts'

/**
 * The gateway tools codex may call. Headless, it refuses any call that would need its own approval,
 * so a tool left out here simply does not work. Connector, app and browser tools are always cleared:
 * what they change is approved in the app (a connector call shows BrandyTerm's own card, in the hub).
 * The skills tools are cleared only with "permitir tudo".
 */
export const codexCleared = (allowAll: boolean): string[] =>
  allowAll ? GATEWAY_TOOL_NAMES : [...[...TOOLS, ...APP_TOOLS].map((t) => t.name), ...BROWSER_TOOL_NAMES]
