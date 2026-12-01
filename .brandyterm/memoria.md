# Memória do projeto

## Projeto
- BrandyTerm (Electron + React/TS), 0.1.0, sem Releases. Só main; memoria.md versionado. ~1976 testes.
- Verificar: typecheck, build, npm test, scripts archive/compact/project-status/project-actions-check, proc-stop-check, codex-listen-check. engine-e2e/ask-e2e/restart-check quebram fora do Electron (settings.ts:3 importa app); adapter/process-smoke saem 0 mesmo falhando.
- Windows: 50 falhas antigas no npm test (34 EPERM de symlink); comparar com a main.
- Limite de 400 linhas por arquivo: engine.ts ~397 (extrair para synthesis.ts), types.ts ~380.
- Dev: `electron-vite dev -w` (sem -w aparecem falsos bugs); mudar o main exige reiniciar.
- Rótulos por plataforma. Só a barra do topo (38px) arrasta a janela (a região engole o clique direito). Fora do macOS, Ctrl+V cola e Ctrl+C copia a seleção.
- TE: hook.py só após `npm run plugins`. Codex ≥0.171.0: TE/RTK por execução (`-c hooks.state`), sem tocar ~/.codex. Sandbox do Codex só grava no projeto; worktrees e validação pré-push vão para thread Claude. Code Mode e `conciseOutput` (off): só Claude.
- `Project.allowAll` fica no estado dos projetos, não no settings.json, para o export não liberar outra máquina.
- Olheiro: sonda a cada 30 s após 2 min de silêncio. Ativo = CPU dos filhos ≥500 ms/30 s, escrita no projeto ou CPU total ≥1000 ms. Loop = 6 resultados iguais (18 com trabalho). Log ~/Library/Logs/brandyterm/runs.log.
- Medir: `npm run perf -- --label X`, `perf:compare -- A B`. Base 2026-11-27: abrir 578 ms, 600 msgs 126 ms, 30 threads 5,45% CPU. Etapas no coordenador (pior caso, 30 planos × 8 etapas): memória 248→285 MB, elementos +31%, sem travadas.
- Perguntas de threads vão ao chat principal e a resposta volta à thread. Incompleta volta uma vez; depois o app completa com o que sabe e avisa o que falta, sem inventar. Aprovações da fila e threads sem sessão não recebem de volta.
- Contas: só Claude tem login de 2ª conta no app (token por conta, criptografado); Codex/Antigravity usam o do CLI. No Windows o terminal troca espaços/quebras por comandos de cursor; a captura trata isso e lê o token após o processo terminar.
- Voltas no Plano dependem de o agente reabrir a etapa e escrever "(volta N/M)"; o app não lê o ralph-loop. Codex não detecta entre turnos; celular não mostra a nota.
- Reduced-motion (ligado nesta máquina) parava loaders: no Windows giram; Mac/Linux/celular mantêm a redução (spinner-motion.test.ts).
- Contexto estourava por pouca folga após resumo e leituras grandes repetidas; com 878a70e: threads 160k, coordenador e chat geral 120k.

## Decisões
- UI limpa. 'Permitindo tudo' sempre visível (segurança). Spinner = executando; âmbar = aguarda você. 'Em execução' é faixa no topo do cartão Plano.
- Retenção: 10 finalizadas + 'Mostrar mais'; >7 dias ou >50/projeto vão ao arquivo morto, sem apagar.
- Repo público: README EN + pt-BR, dados fictícios. Push só com aprovação. 'Subir para produção' = commit + push origin/main. "Continue as threads" = retomar interrompidas.
- Coordenador é o centro da conversa; threads só trabalham. Limite 300k tokens (custo); tasks só criam threads (até 3 paralelas); `forward` complementa thread. Clicar no projeto mostra o coordenador, com etapas das threads como subnível (visão geral).
- Perguntas: `PERGUNTA:`, recomendada primeiro, com contexto (thread, atividade, motivo, opções, consequências); várias viram stepper; respondidas ficam só na thread. Acompanhamento: faz agora, fez, vem, falta.
- Resumos com rótulos únicos ('O que mudou' primeiro; 'Precisa de você'/'Falta' no cartão do coordenador); síntese guarda início e fim de respostas longas.
- Threads não reiniciam/matam o app: usar worktree.
- Claude/Codex usam `open_thread`; Antigravity não. Prometeu delegar sem criar: uma nova tentativa, depois aviso.
- Fila de apply é a única via para a main: um patch por vez, falha trava os seguintes. Patches excluem memoria.md (quebra o git apply).
- Parar processos exige confirmação. Hooks e config global intocados. Atualização só avisa.
- Permitir tudo: ligado por padrão, desligável por projeto; fila, bloqueio do Vivo e proteção do app seguem valendo.
- Antigravity: só leitura, sem anexos/hooks/MCP, sem ~/notas/Vivo.
- Sem Rust/Tauri (Agent SDK só TS/Python), sem multiagente por arquivo (coordenação come o ganho), sem RAG; aprovados cache do prefixo e memória por partes.
- Chat geral sem ferramentas; só encaminha se o assunto é claramente um projeto. Criar/clonar exige confirmação e recusa caminhos perigosos.
- Performance é prioridade: medir antes e depois. Olheiro só avisa com indício real (usuário renderiza vídeos).
- Uso das contas: atualização a cada 5 min só com a leitura gratuita.

## Mapa
- Fila: shared/apply-queue.ts, main/apply-*.ts, ApplyQueuePanel.tsx. Mensagens: main/*-queue.ts.
- Processos: Overview*.tsx, ProcessPanel.tsx, main/proc-*.ts. Arquivo morto: main/archive(-ipc).ts. Autocompact: shared/context-limit.ts.
- Perguntas: thread-report*.ts, shared/ask-*.ts, AskStepper.tsx. Tema: shared/themes.ts. Config: settings-*.ts.
- main/adapters/, remote/, browser/, connectors/. Execução: RunPanel.tsx, RunActivity.tsx.
- Skills: main/plugin-scan.ts, main/skills/auto-refresh.ts. Arraste: dropped-files.ts. ConfirmRemove.tsx. Sem testes que renderizem tela.
- Contas: main/account-login-{scan,session}.ts, account-usage.ts, account-ipc.ts, AccountLogin.tsx, scripts/login-capture.ts. Terminal: terminal-{keys,clipboard}.ts.
- Clique no projeto → coordenador: App.tsx, useThreadActions.ts, thread-selection.ts; no celular o toque segue abrindo a lista de threads.
- scripts/prompt-size.ts (--ledger/--since). Análises: docs/analise/.

## Pendências
- Confirmar push da main delegado em 2026-12-01 (clique no projeto → coordenador, etapas no coordenador, 'Em execução', arraste, ConfirmRemove); depois testar no app, inclusive botões e rascunho.
- Fila, em ordem: 981cec4 (cache + memória por partes), ccbc3b6/f723cd0 (skills Matt Pocock), 878a70e (contexto, reinicia), 1fadcc7/843db6c → bb1d9b6 → b2fccc8 → performance → olheiro → chat geral → 2ec29dd (open_thread) → perguntas com contexto (reinicia) → 6291e02 (login 2ª conta + Ctrl+V/C) + reforço da captura; voltas no Plano; uso real das contas. Se falhar, rebasear.
- 878a70e: falta ver tela, 'Continuar em sessão nova', estouro real e tempo.
- Loader Windows: sem commit; conferir no app e num Mac.
- Após reiniciar: mattpocock-skills:* em skills.log; medir cache (prompt-size --ledger); testar com modelos reais perguntas de thread, 'como está?' e custo (+1.290 car./conversa, +293/thread); login real de 2ª conta no Windows; voltas no Plano em thread Claude nova.
- Testar no app (Mac/Windows): renderer, chat geral, conciso, permitir tudo, remoto, plugins, skills, Esc 2x, olheiro com render real.
- Coordenador aceitou 2 threads e nada começou: investigar.
- Auditoria do prompt: ask descarta ações e memória; rotação de sessão na síntese pode apagar conversa recente. Orquestrador: rota ignora model/effort; skill não chega ao plano.
- Provável, sem prova: retomada termina vazia porque o app toma fim de aviso antigo de tarefa em segundo plano como resposta.
- Segurança: revogar token Claude exposto (claude.ai/settings/claude-code); possível token Telegram em kit-router_*.json (~/.claude/plugins/store/): trocar e apagar. Ponte sem defesa contra prompt injection. Electron 33 sem suporte.
- NOTREACHED box_fragment_painter (sem reprodução): anotar contexto, --remoteDebuggingPort 9222.
- Ads/GA: OAuth 403 (falta usuário de teste). README: GIF e TODO_BMC_USER.

## Recente
- 2026-12-01: login Windows corrigido (token quebrado por comandos de cursor); tela com copiar link, campo do código, tentar de novo e erro; captura reforçada; na fila, sem teste real.
- 2026-12-01: voltas no Plano e loader Windows prontos; testes, typecheck e build ok, sem conferir tela.
- 2026-12-01: painel de contas lê uso real sem custo a cada 5 min (renovação do limite, falta de dado, leitura antiga, contas com mesmos limites); na fila.
- 2026-12-01: 'Autocompact is thrashing' resolvido na branch (mais folga, erro em português, sessão nova); typecheck e build ok, sem falhas novas.
- 2026-12-01: clique no projeto → coordenador e etapas no coordenador prontos; testes, tipos e build ok, sem teste no app.
- 2026-12-01: commit + push da main delegado à thread 'Commit e push da main'; itens da fila ficam fora até serem aplicados.
