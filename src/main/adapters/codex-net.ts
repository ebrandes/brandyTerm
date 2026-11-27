/**
 * Per-run overrides that let a Codex work thread serve and call localhost (dev servers, tests).
 * Without network_access even listen() fails (EPERM); network_access alone would open the whole
 * internet. The network proxy, with no allowed domain, keeps it local. All three go together.
 */
export const LOCAL_NET = [
  'sandbox_workspace_write.network_access=true',
  'features.network_proxy.enabled=true',
  'features.network_proxy.allow_local_binding=true'
]
