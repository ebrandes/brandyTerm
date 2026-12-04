// One transient message for failures of fire-and-forget actions (open a file, open a port). No DOM.
/** 'ok': a confirmation (copied, saved), not a failure */
export type NoticeKind = 'error' | 'ok'
type Listener = (msg: string | null, kind?: NoticeKind) => void
const subs = new Set<Listener>()

/** The text a user should read for a failed IPC call. */
export const errorText = (e: unknown): string =>
  String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export function showNotice(msg: string, kind: NoticeKind = 'error'): void { for (const s of subs) s(msg, kind) }
export function onNotice(cb: Listener): () => void { subs.add(cb); return () => { subs.delete(cb) } }

/** `void api.x().catch(report)`: shows why an action failed. */
export const report = (e: unknown): void => showNotice(errorText(e))

/** `void api.x().then(reportRefusal, report)`: shows why the main process refused an action ({ ok: false }). */
export const reportRefusal = (r: { ok: boolean; error?: string } | undefined): void => {
  if (r && !r.ok) showNotice(r.error ?? 'Não deu para concluir a ação.')
}
