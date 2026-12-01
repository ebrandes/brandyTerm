# Memória do projeto

## Projeto
- BrandyTerm (Electron + React/TS), 0.1.0, sem Releases. Só main; memoria.md versionado. ~1976 testes.
- Verificação: typecheck, build, npm test, scripts archive/compact/project-status/project-actions-check, proc-stop-check, codex-listen-check. engine-e2e/ask-e2e/restart-check quebram fora do Electron (settings.ts:3 importa app); adapter/process-smoke saem 0 mesmo falhando.
- Limite de 400 linhas: engine.ts ~397 (extrair synthesis.ts), types.ts ~380.
- Dev: `electron-vite dev -w` (sem -w surgem falsos bugs). Mudanças no main exigem reiniciar.
- Mac e Windows: rótulos por plataforma. Só a barra do topo (38px) arrasta a janela, porque a região de arraste engole o clique direito.
- TE: hook.py só após `npm run plugins`. Codex ≥0.171.0: TE/RTK por execução (`-c hooks.state`), sem tocar ~/.codex.
- Code Mode e estilo conciso (`conciseOutput`, off) só no Claude.
- Sandbox do Codex só grava no projeto; worktrees e validação pré-push vão para thread Claude.
- `Project.allowAll` fica no estado dos projetos, fora do settings.json, para o export não liberar outra máquina.
- Olheiro: sonda a cada 30 s após 2 min de silêncio. Ativo = CPU dos filhos ≥500 ms/30 s, escrita no projeto ou CPU total ≥1000 ms. Loop = 6 resultados iguais (18 com trabalho). Log em ~/Library/Logs/brandyterm/runs.log.
- Medição: `npm run perf -- --label X`, `npm run perf:compare -- A B`. Base 2026-11-27: abrir 578 ms, 600 msgs 126 ms, 30 threads 5,45% CPU.
- Perguntas das threads aparecem no chat principal e a resposta volta para a thread. Pergunta incompleta volta uma vez para a thread; se seguir incompleta, o app completa com o que sabe e avisa o que faltou, sem inventar efeitos (motivo no cartão, texto intacto). Aprovações da fila e threads sem sessão não recebem a pergunta de volta.

## Decisões
- UI limpa. 'Permitindo tudo' sempre visível (segurança). Spinner = em execução; âmbar = aguardando você.
- Retenção: 10 finalizadas + 'Mostrar mais'. >7 dias ou >50 por projeto vão para o arquivo morto, sem apagar.
- Repo público: README EN + pt-BR, dados fictícios. Push só com aprovação. 'Subir para produção' = commit + push origin/main. "Continue as threads" = retomar as interrompidas.
- Coordenador: limite de 300k tokens (custo). Tasks só criam threads (até 3 em paralelo). `forward` complementa uma thread.
- Coordenador é o centro da conversa; threads só trabalham. Perguntas chegam com contexto (thread, o que fazia, por quê, opções com consequências, recomendada). Acompanhamento por thread: faz agora, fez, vem, falta. Pergunta/resposta respondidas saem do chat do coordenador e ficam só na thread (2026-11-29).
- Resumos com rótulos únicos ('O que mudou' primeiro; 'Precisa de você' e 'Falta' no cartão do coordenador); síntese guarda início e fim de respostas longas (2026-11-29).
- Threads não reiniciam nem matam o app: usar worktree.
- Claude/Codex podem abrir threads (`open_thread`); Antigravity não. Prometeu delegar sem criar: uma nova tentativa, depois aviso.
- Fila de apply é a única via para a main: um patch por vez, falha trava os de trás. Patches excluem memoria.md (quebra o git apply).
- Perguntas: `PERGUNTA:` com a recomendada primeiro; várias viram stepper.
- Parar processos exige confirmação. Hooks e config global intocados. Atualização só avisa.
- Permitir tudo: ligado por padrão, desligável por projeto; fila, bloqueio do Vivo e proteção do app continuam valendo.
- Antigravity: só leitura, sem anexos/hooks/MCP, sem ~/notas/Vivo.
- Rust/Tauri: não, Agent SDK só existe em TS/Python.
- Chat geral: sem ferramentas. Só encaminha quando o assunto é claramente um projeto (citar o nome não basta, era o bug). Criar/clonar exige confirmação e recusa caminhos perigosos.
- Performance é prioridade: medir antes e depois.
- Multiagente por arquivo descartado: coordenação come o ganho.
- 'Em execução' é faixa no topo do cartão Plano (bloco solto rejeitado).
- Olheiro só avisa com indício real, porque o usuário renderiza vídeos.
- RAG desnecessário. Aprovados cache do prefixo e memória por partes (2026-11-28).

## Mapa
- Fila: shared/apply-queue.ts, main/apply-*.ts, ApplyQueuePanel.tsx. Mensagens: main/*-queue.ts.
- Processos: Overview*.tsx, ProcessPanel.tsx, main/proc-*.ts. Arquivo morto: main/archive(-ipc).ts. Autocompact em 120k (shared/context-limit.ts).
- Perguntas: thread-report*.ts, shared/ask-*.ts, AskStepper.tsx. Tema: shared/themes.ts. Configurações: settings-*.ts.
- main/adapters/, remote/, browser/, connectors/. Execução: RunPanel.tsx, RunActivity.tsx.
- Skills: main/plugin-scan.ts, main/skills/auto-refresh.ts. Arrastar arquivos: dropped-files.ts.
- Confirmação de remoção (contas e conectores): components/ConfirmRemove.tsx (+ confirm-remove.test.ts). Não há testes que renderizem a tela.
- scripts/prompt-size.ts (--ledger/--since). Análises em docs/analise/ (inclui 2026-11-29-resumos-antes-depois.md e 2026-11-29-perguntas-e-acompanhamento-antes-depois.md).

## Pendências
- Main local em 5e38d86 sem push; push só após teste do usuário.
- Fila, na ordem: 981cec4 (cache + memória por partes), ccbc3b6/f723cd0 (skills Matt Pocock), 1fadcc7/843db6c → bb1d9b6 → b2fccc8 → performance → olheiro recalibrado → chat geral → 2ec29dd (open_thread) → perguntas com contexto e acompanhamento por thread (reinicia). Se algum falhar, rebasear.
- Após reiniciar: conferir mattpocock-skills:* em skills.log; medir cache com prompt-size --ledger; testar pergunta de thread e 'como está?' com modelos reais, entender duas threads só pelo coordenador e medir custo extra (+1.290 caracteres por conversa do coordenador, +293 por thread).
- Sem commit (renderer): 'Em execução', arraste real de arquivos (Finder/Explorer), modal ConfirmRemove em contas/conectores — testar visual no Mac e Windows.
- Testar no app (Mac/Windows): chat geral, conciso, permitir tudo, remoto, plugins, skills, Esc 2x, olheiro com render real (Windows não testado).
- Delegado: bug do coordenador (aceitou 2 threads e nada começou).
- Auditoria do prompt: ask descarta ações e memória; rotação de sessão na síntese pode apagar conversa recente. Orquestrador: rota ignora model/effort, skill não chega ao plano.
- Segurança: possível token do Telegram em kit-router_*.json (~/.claude/plugins/store/) — trocar e apagar. Ponte sem defesa contra prompt injection. Electron 33 fora de suporte.
- NOTREACHED box_fragment_painter (sem reprodução): anotar contexto e usar --remoteDebuggingPort 9222.
- Ads/GA: OAuth 403 (falta usuário de teste). README: faltam GIF e TODO_BMC_USER. Lacunas frente ao Claude Code não delegadas.

## Recente
- 2026-11-28: olheiro recalibrado contra falsos avisos durante render, na fila.
- 2026-11-28: bug do coordenador delegado a thread pesada.
- 2026-11-28: modal ConfirmRemove em contas (compartilhado com conectores, Esc/clique fora cancelam), 1912/1912, sem commit.
- 2026-11-29: delegados ocultar pergunta/resposta no coordenador e melhorar resumos e síntese.
- 2026-11-29: ocultar pergunta/resposta e resumos com rótulos únicos prontos (1926/1926), já na main local.
- 2026-11-29: usuário achou coordenador vago e perguntas sem contexto; delegada thread 'Coordenador como centro da conversa'.
- 2026-11-29: perguntas com contexto e acompanhamento por thread prontos (1976/1976), na fila aguardando aprovação.
- 2026-12-01: usuário pediu subir tudo; delegado commit do renderer + push da main local. Itens da fila ficam para depois da aprovação.
