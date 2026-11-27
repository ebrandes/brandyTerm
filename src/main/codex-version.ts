/** The oldest Codex this app fully supports: per-run hooks and trust records were verified from it on. */
export const MIN_CODEX = [0, 171, 0]

export function versionProblem(text: string | null): string | null {
  const found = /(\d+)\.(\d+)\.(\d+)/.exec(text ?? '')
  const parts = found?.slice(1).map(Number)
  const diff = parts && MIN_CODEX.map((min, i) => parts[i] - min).find((d) => d)
  if (parts && (diff ?? 0) >= 0) return null
  return `Codex ${found?.[0] ?? 'de versão desconhecida'} sem hooks por execução verificados: atualize para ${MIN_CODEX.join('.')} ou mais novo`
}

/** a version that could not be read is not called old */
export const codexOutdated = (text: string | undefined): boolean => /\d+\.\d+\.\d+/.test(text ?? '') && !!versionProblem(text!)
