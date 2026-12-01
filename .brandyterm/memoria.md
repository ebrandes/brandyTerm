# Memória do projeto

## Projeto
- BrandyTerm (Electron + React/TS), 0.1.0, sem Releases. Só main; memoria.md versionado e publicado. ~1976 testes.
- Verificar: typecheck, build, npm test, scripts archive/compact/project-status/project-actions-check, proc-stop-check, codex-listen-check. engine-e2e/ask-e2e/restart-check quebram fora do Electron (settings.ts:3 importa app); adapter/process-smoke saem 0 mesmo falhando.
- Windows: 50 falhas antigas no npm test (34 EPERM de symlink); comparar com a main.
- Limite de 400 linhas: engine.ts ~397 (extrair para synthesis.ts), types.ts ~380.
- Dev: `electron-vite dev -w` (sem -w surgem falsos bugs); mudar o main exige reiniciar.
- Só a barra do topo (38px) arrasta a janela (a região engole o clique direito). Fora do macOS, Ctrl+V cola e Ctrl+C copia a seleção.
- TE: hook.py só após `npm run plugins`. Codex ≥0.171.0: TE/RTK por execução (`-c hooks.state`), sem tocar ~/.codex. Sandbox do Codex só grava no projeto; worktrees e validação pré-push vão para thread Claude. Code Mode e `conciseOutput` (off): só Claude.
- `Project.allowAll` fica no estado dos projetos, não no settings.json, para o export não liberar outra máquina.
- Olheiro: sonda a cada 30 s após 2 min de silêncio. Ativo = CPU dos filhos ≥500 ms/30 s, escrita no projeto ou CPU total ≥1000 ms. Loop = 6 resultados iguais (18 com trabalho). Log ~/Library/Logs/brandyterm/runs.log.
- Medir: `npm run perf -- --label X`, `perf:compare -- A B`. Base 2026-11-27: abrir 578 ms, 600 msgs 126 ms, 30 threads 5,45% CPU. Etapas no coordenador: memória 248→285 MB, elementos +31%.
- Perguntas de threads vão ao chat principal e a resposta volta à thread. Incompleta volta uma vez; depois o app completa com o que sabe e avisa o que falta, sem inventar. Aprovações da fila e threads sem sessão não recebem de volta.
- Contas: só Claude tem login de 2ª conta no app (token por conta, criptografado); Codex/Antigravity usam o do CLI. No Windows a captura trata comandos de cursor e lê o token após o processo terminar.
- Voltas no Plano dependem de o agente escrever "(volta N/M)"; o app não lê o ralph-loop. Codex não detecta entre turnos; celular não mostra a nota.
- Reduced-motion: no Windows loaders giram; Mac/Linux/celular mantêm a redução.
- Limites de contexto (folga contra estouro): threads 160k, coordenador e chat geral 120k.

## Decisões
- UI limpa. 'Permitindo tudo' sempre visível (segurança). Spinner = executando; âmbar = aguarda você. 'Em execução' é faixa no topo do cartão Plano.
- Retenção: 10 finalizadas + 'Mostrar mais'; >7 dias ou >50/projeto vão ao arquivo morto, sem apagar.
- Repo público: README EN + pt-BR, dados fictícios; sem valores ou caminhos sensíveis aqui. Push só com aprovação. 'Subir para produção' = commit + push origin/main. "Continue as threads" = retomar interrompidas.
- Coordenador é o centro da conversa; threads só trabalham. Limite 300k tokens (custo); tasks só criam threads (até 3 paralelas); `forward` complementa thread. Clicar no projeto abre o coordenador com etapas das threads como subnível.
- Perguntas: `PERGUNTA:`, recomendada primeiro, com contexto (thread, atividade, motivo, opções, consequências); várias viram stepper; respondidas ficam só na thread. Acompanhamento: faz agora, fez, vem, falta.
- Resumos com rótulos únicos ('O que mudou' primeiro); síntese guarda início e fim de respostas longas.
- Threads não reiniciam/matam o app: usar worktree.
- Claude/Codex usam `open_thread`; Antigravity não. Prometeu delegar sem criar: uma nova tentativa, depois aviso.
- Fila de apply é a única via para a main: um patch por vez, falha trava os seguintes. Patches excluem memoria.md (quebra o git apply).
- Parar processos exige confirmação. Hooks e config global intocados. Atualização só avisa.
- Permitir tudo: ligado por padrão, desligável por projeto; fila, bloqueio do Vivo e proteção do app seguem valendo.
- Antigravity: só leitura, sem anexos/hooks/MCP, sem ~/notas/Vivo.
- Sem Rust/Tauri (Agent SDK só TS/Python); sem multiagente por arquivo (coordenação come o ganho); sem RAG. Aprovados cache do prefixo e memória por partes.
- Chat geral sem ferramentas; só encaminha se o assunto é claramente um projeto. Criar/clonar exige confirmação e recusa caminhos perigosos.
- Performance é prioridade: medir antes e depois. Olheiro só avisa com indício real (usuário renderiza vídeos).
- Uso das contas: atualização a cada 5 min só com a leitura gratuita.
- Remoto bilateral: um código de pareamento vale nos dois sentidos; cada computador vê e comanda os projetos visíveis do outro, e o Acesso remoto liga também em quem digita o código. Celular só controla; versões antigas seguem num sentido só.

## Mapa
- Fila: shared/apply-queue.ts, main/apply-*.ts, ApplyQueuePanel.tsx. Mensagens: main/*-queue.ts.
- Processos: Overview*.tsx, ProcessPanel.tsx, main/proc-*.ts. Arquivo morto: main/archive(-ipc).ts. Autocompact: shared/context-limit.ts.
- Perguntas: thread-report*.ts, shared/ask-*.ts, AskStepper.tsx. Tema: shared/themes.ts. Config: settings-*.ts.
- main/adapters/, remote/ (mutual-peer.ts, host-pairing.ts, hosts.ts), browser/, connectors/. Execução: RunPanel.tsx, RunActivity.tsx.
- Skills: main/plugin-scan.ts, main/skills/auto-refresh.ts. Arraste: dropped-files.ts. ConfirmRemove.tsx. Sem testes que renderizem tela.
- Contas: main/account-login-{scan,session}.ts, account-usage.ts, account-ipc.ts, AccountLogin.tsx, scripts/login-capture.ts. Terminal: terminal-{keys,clipboard}.ts.
- Clique no projeto → coordenador: App.tsx, useThreadActions.ts, thread-selection.ts; no celular o toque abre a lista de threads.
- scripts/prompt-size.ts (--ledger/--since). Análises: docs/analise/.

## Pendências
- Testar no app (Mac/Windows): faixa 'Em execução', arraste, ConfirmRemove, botões e rascunho, chat geral, conciso, permitir tudo, remoto bilateral, plugins, Esc 2x, olheiro com render real, loader no Windows, etapas no coordenador.
- Com modelos reais: perguntas de thread, 'como está?', custo (+1.290 car./conversa, +293/thread); 'Continuar em sessão nova' e estouro real; login de 2ª conta no Windows; voltas no Plano em thread Claude nova. Conferir mattpocock-skills:* em skills.log e medir cache (prompt-size --ledger).
- Remoto: o Mac não lista o Windows em 'Computadores na rede' (o Windows lista o Mac); thread 'Remoto bilateral' investiga. Correção aguarda aprovação em Aplicações.
- Bug: coordenador aceitou 2 threads e nada começou (delegado).
- Auditoria do prompt: ask descarta ações e memória; rotação de sessão na síntese pode apagar conversa recente; rota do orquestrador ignora model/effort; skill não chega ao plano.
- Provável: retomada termina vazia ao tomar fim de aviso antigo de tarefa em segundo plano como resposta.
- Segurança: revogar token Claude exposto; possível token Telegram em plugin de terceiros: trocar e apagar. Ponte sem defesa contra prompt injection. Electron 33 sem suporte.
- NOTREACHED box_fragment_painter (sem reprodução): anotar contexto, --remoteDebuggingPort 9222.
- Ads/GA: OAuth 403 (falta usuário de teste). README: GIF e TODO_BMC_USER.

## Recente
- Até 2026-11-29: perguntas com contexto e acompanhamento por thread; coordenador como centro da conversa (usuário o achou vago).
- 2026-12-01: etapas das threads como subnível do coordenador; clique no projeto sempre abre o coordenador.
- 2026-12-01: login de 2ª conta no Windows, uso das contas, voltas no Plano e contexto esgotado na main.
- 2026-12-01: publicado em origin/main (fbe0b33), typecheck/build/1976 testes ok; falta teste visual.
- 2026-12-01: conflito de merge na memoria.md resolvido; delegada thread 'Remoto bilateral'.
- 2026-12-01: remoto bilateral implementado (não publicado). O Mac não via o Windows por escolha de segurança anterior, não por defeito.
- 2026-12-01: o Mac ainda não lista o Windows na descoberta; repassado à thread 'Remoto bilateral'.
- 2026-12-01: usuário pediu pull/commit/push; delegada thread 'Pull, commit e push da main'.
