# Plugins, MCPs/conectores e skills nas threads (2026-11-27)

## Resumo

- Conectores chegam à execução no Claude. No Codex a chamada era recusada sem "Permitir tudo": corrigido.
- Skills e plugins chegam às threads do Claude. Codex, Antigravity e o coordenador não os carregam.
- O servidor MCP que vem dentro de um plugin **nunca inicia**. O app agora avisa isso de forma visível.
- Não havia dado estruturado de uso. Agora há selos ao vivo, contagem no histórico e a lista "Disponível nesta thread".

## Como cada coisa é instalada e carregada

| Origem | Instalação | Carga nas threads Claude |
|---|---|---|
| Plugins do app (superpowers, TokenEconomizer etc.) | vêm no pacote (`npm run plugins`); os opcionais usam `claude plugin install` | `Engine.pluginsFor`: entra todo plugin com pasta, menos ferramentas e o scanner |
| Plugins do usuário (~/.claude) | instalados pelo Claude Code | só os ligados no painel Skills (`thread-plugins.json`) |
| "pessoal" (~/.claude/skills e commands) | plugin gerado com links (junctions no Windows) | ligado por padrão, em projeto sem lista |
| Botão "+" (commit 92758aa) | análise, revisão, confirmação e cópia para `userData/added-plugins` | liga globalmente e na lista do projeto aberto; outros projetos com lista ficam de fora |
| Projeto com `.brandyterm/skills.json` | painel Skills do projeto | só o que a lista resolve, mais o plugin gerado do projeto |
| Conectores (MCP) | catálogo, formulário ou importação do Claude (`src/main/connectors/`) | por um único servidor MCP, o gateway `brandy` (`list_connectors`, `connector_tools`, `call_connector`) |

As execuções do Claude usam `settingSources: ['project']`, `strictMcpConfig: true` e `plugins: [{type: 'local', path}]`. Nada de `~/.claude` entra sozinho.

| Quem executa | Plugins e skills | Conectores | Ferramentas |
|---|---|---|---|
| Thread Claude | sim | sim, pelo gateway | completas, com aprovação |
| Thread Codex | **não** | sim, pelo gateway (`-c mcp_servers.brandy.*`) | as do Codex |
| Antigravity | não | não | sem mudança nesta entrega |
| Coordenador, chat geral e roteador | não (a execução não recebe pastas de plugin) | não | nenhuma (`tools: 'none'`, por desenho) |

## Teste ponta a ponta

`npm run build && node scripts/usage-e2e.ts`: instala um plugin de exemplo pela mesma função de gravação do "+" (`installAdded`), com uma skill e um MCP próprio; cadastra o mesmo MCP de exemplo como conector no hub e no gateway reais; roda os CLIs reais (Claude e Codex).

Limites do teste:

- O modelo é **roteirizado**, num servidor local. Isso prova o encanamento (oferta, execução, resultado), não que um modelo real escolha usar a ferramenta.
- Nenhuma credencial real foi lida. `HOME`, `CLAUDE_CONFIG_DIR` e `CODEX_HOME` são temporários; `~/.claude` e `~/.codex` não são usados.
- A tela do "+" (análise e confirmação), a escolha no painel Skills e a lista por projeto não passam por este roteiro; têm testes unitários.
- **Code Mode: não verificado.** Mesmo com a opção ligada, a ferramenta REPL não apareceu no ambiente isolado.

| Verificação | Claude antes | Claude depois | Codex sem "tudo" antes | Codex depois |
|---|---|---|---|---|
| Skill listada e texto entregue | sim | sim | não | não |
| Conector executado e resultado entregue | sim | sim | **não** ("requires approval", sem cartão) | sim, com cartão do BrandyTerm |
| MCP do próprio plugin iniciado | não | não | não | não |
| Dados de uso | nenhum | skill, plugin e MCP | nenhum (atividade "mcp_tool_call") | MCP |

Com "Permitir tudo", o Codex já executava o conector; só não mostrava qual.

## Problemas por gravidade

### Alta

1. **MCP dentro de plugin não inicia.** Causa: `strictMcpConfig`. O único aviso era uma dica ao passar o mouse e um item no rodapé da revisão. Agora há aviso visível na revisão do "+", selo "MCP não inicia" no painel e item na lista da thread. O comportamento em si depende de decisão (abaixo).
2. **Codex recusava conectores sem "Permitir tudo".** O Codex sem tela pedia a própria aprovação e ninguém respondia. **Corrigido:** as ferramentas do gateway passam no Codex e a aprovação continua no cartão do BrandyTerm.
3. **Codex não recebe plugins nem skills.** Não corrigido (decisão). A lista da thread agora diz isso.

### Média

4. **Lista por projeto esconde instalações.** O "+" liga o item no projeto aberto; outro projeto com lista própria não o recebe e só havia um aviso na hora. A lista da thread agora mostra "fora da lista deste projeto".
5. **"pessoal" some em projeto com lista.** Com `.brandyterm/skills.json` e catálogo legível, `projectDirs` não inclui o conjunto antigo, então as skills de `~/.claude/skills` não chegam, mesmo com "Suas skills" ligado. Achado por leitura do código (`src/main/skills/project-dirs.ts`). A lista da thread já segue essa regra. Mudar a carga depende de decisão.
6. **Nota enganosa do Chrome DevTools MCP.** Dizia "carregado em todas as threads do Claude", mas só as skills carregam. **Corrigido o texto.**
7. **Coordenador sem ferramentas.** Não usa conector nem skill. É intencional, mas surpreende quem pede a ele.
8. **Sem dados de uso.** **Corrigido:** eventos de uso dos dois agentes e contagem no hub de conectores.
9. **Skill chamada dentro de script do Code Mode** pode não gerar selo. Não verificado. Conectores são contados pelo hub e não dependem disso.

### Baixa

10. Instalar um plugin opcional do app usa `claude plugin install`, que grava em `~/.claude` (diferente do "+"). Não alterado nem executado no teste.
11. Não há uma tela como o `/mcp` que reúna estado e ferramentas de tudo; a lista da thread cobre o que está disponível, não testa conexões.

## Comparação com o Claude Code

| Recurso | Claude Code | BrandyTerm |
|---|---|---|
| `/mcp` | lista servidores, estado, autenticação e ferramentas; MCP de plugin ligado inicia sozinho | painel Conectores, com aprovação por ferramenta e uso também no Codex; MCP de plugin não inicia |
| `/plugins` | marketplaces, ligar por escopo, atualizar e remover | "+" com revisão de segurança, remover o que o app instalou e ligar por projeto; sem atualização por essa tela |
| Skills | carrega as pessoais, as do projeto e as de plugins | pessoais via "pessoal" (ver item 5), do projeto via `settingSources`, plugins escolhidos; nada disso no Codex |
| Visibilidade de uso | chamada aparece na conversa | selo ao vivo no cartão e na conversa, mais contagem acumulada |

## Selos

- Ao vivo: "usando MCP Google Ads". O MCP apaga quando a chamada termina. Skill e plugin ficam acesos até o fim da execução, porque a chamada `Skill` só entrega o texto e o trabalho vem depois.
- Histórico: "MCP Google Ads ×3", no cartão (até 3, mais "+N"), no painel de execução e no celular.
- "Disponível nesta thread", dentro de Detalhes: plugins, skills, conectores e o que não vai carregar, com o motivo. É calculado do estado atual do app, não do que uma execução antiga carregou. Não aparece em projeto de outra máquina.
- A contagem começa nesta versão; threads antigas não ganham histórico.

## Decisões pendentes

| Decisão | Recomendação | Motivo e custo |
|---|---|---|
| MCP de plugin | **Oferecer "criar conector" em um clique** a partir do `.mcp.json`; manter `strictMcpConfig` | passa por confiança, cofre e aprovação, e vale para o Codex. Exige tratar `${CLAUDE_PLUGIN_ROOT}` e variáveis de ambiente |
| Skills no Codex | **Fazer em etapa própria**, só com o texto das skills, sem hooks nem MCP | precisa definir como entregar sem gravar em `~/.codex` |
| "pessoal" em projeto com lista | **Incluir quando "Suas skills" estiver ligado** | hoje o interruptor parece valer e não vale; aumenta o contexto dessas threads |
| Ferramentas no coordenador | **Manter sem** | delegar a uma thread preserva aprovação e custo previsível |

## Como testar no app

1. Thread Claude: pedir uma skill e uma chamada a um conector. Ver o selo ao vivo e, no fim, a contagem no cartão e na conversa.
2. Repetir no Codex com "Permitir tudo" desligado: o cartão de aprovação deve aparecer e a chamada deve funcionar.
3. Abrir Detalhes e conferir "Disponível nesta thread" em um projeto com lista e em um sem lista.
4. No "+", analisar um plugin com MCP: aviso amarelo na revisão e selo no painel.
5. Com Code Mode ligado, usar skill e conector e conferir os selos (não verificado).

No Windows:

- junctions do plugin "pessoal" e do plugin gerado do projeto;
- Codex chamando conector pelo pipe do gateway, com e sem "Permitir tudo";
- remover um plugin do "+" com um arquivo dele em uso;
- selos e lista com caminhos de projeto com barra invertida.
