import type { AddReview, PackageRisk, PluginInventory } from '../../../shared/plugin-add.ts'

const RISK: Record<PackageRisk, string> = {
  alto: 'Risco alto: roda comandos por conta própria',
  medio: 'Risco médio: traz scripts ou comandos que podem ser executados',
  baixo: 'Risco baixo: só texto de instruções'
}

function Group({ title, items, empty }: { title: string; items: string[]; empty?: boolean }) {
  if (!items.length && !empty) return null
  return (
    <section className="add-group">
      <h4>{title} ({items.length})</h4>
      {items.length > 0 && (
        <ul>
          {items.map((text, i) => (
            <li key={`${i}:${text}`}><code>{text}</code></li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** What the person should know about how threads will (and won't) use this package. */
function limits(inv: PluginInventory): string[] {
  return [
    inv.hooks.length > 0 && 'Os hooks rodam sozinhos em toda thread do Claude, com as suas permissões de usuário.',
    (inv.scripts.length > 0 || inv.inline.length > 0) && 'Scripts e comandos embutidos podem rodar quando uma thread usar a skill ou o comando.',
    'Vale para as threads do Claude. Codex e Antigravity não carregam plugins.',
    'Fica na pasta de dados do app: ~/.claude e ~/.codex não mudam, e a recusa do Antigravity a projetos com hooks, MCP ou plugins não se aplica.'
  ].filter((x): x is string => !!x)
}

/** The read-only inventory of one package: nothing in it ran to produce this. */
export function PluginReview({ review }: { review: AddReview }) {
  const inv = review.inventory
  return (
    <div className="add-review">
      <h4 className="add-title">
        {inv.name}
        {inv.version && <span> {inv.version}</span>}
      </h4>
      {inv.description && <p className="conn-hint">{inv.description}</p>}
      <p className="add-origin">
        <span>Origem: <code>{review.origin}</code></span>
        {review.commit && <span>Commit: <code>{review.commit}</code></span>}
        <span>{inv.files} arquivos</span>
      </p>
      <p className={`add-risk ${inv.risk}`}>{RISK[inv.risk]}</p>
      <Group title="Hooks" empty items={inv.hooks.map((h) => `${h.event}: ${h.command}`)} />
      <Group title="Servidores MCP" empty items={inv.mcp.map((s) => `${s.name}: ${s.command}`)} />
      {inv.mcp.length > 0 && (
        <div className="add-warn">
          ⚠ MCP deste plugin não inicia nas threads ({inv.mcp.map((s) => s.name).join(', ')}). O resto do plugin carrega; para usar o
          MCP, cadastre o servidor em Conectores.
        </div>
      )}
      <Group title="Servidores LSP" items={inv.lsp.map((s) => `${s.name}: ${s.command}`)} />
      <Group title="Comandos" items={inv.commands} />
      <Group title="Skills" items={inv.skills} />
      <Group title="Agentes" items={inv.agents} />
      <Group title="Scripts e executáveis" empty items={inv.scripts} />
      <Group title="Markdown que executa comandos" items={inv.inline} />
      <Group title="Links para fora do pacote (não são copiados)" items={inv.links} />
      {inv.warnings.map((w) => (
        <div key={w} className="add-warn">⚠ {w}</div>
      ))}
      <ul className="add-limits">
        {limits(inv).map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
    </div>
  )
}
