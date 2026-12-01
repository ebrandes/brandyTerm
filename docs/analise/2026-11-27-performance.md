# Desempenho do BrandyTerm — 2026-11-27

## Resumo

| o que | base | depois |
| --- | ---: | ---: |
| interface pronta ao abrir o app | 3747 ms | 578 ms |
| abrir uma thread de 600 mensagens | 832 ms | 126 ms |
| 30 threads transmitindo: CPU total | 8,50% | 5,45% |
| 30 threads transmitindo: IPC | 59,9 MB/s | 20,9 MB/s |

Troca aceita na rodada 3: sob carga, o atraso p99 do event loop sobe cerca de 3 ms (ver a rodada).
Não apareceu vazamento de memória relevante em 10 minutos de carga.

## Método e máquina

- Apple M3, 8 núcleos, 16 GB, macOS (Darwin 24.6.0). Havia outros apps abertos; a carga média variou de 2 a 8.
- Build de produção, instância separada com `BRANDY_USER_DATA` temporário, dados sintéticos (4 projetos, ~120 threads, estado de ~2,2 MB, uma thread com 600 mensagens). Nenhum agente real é chamado e os dados reais não são lidos.
- 3 repetições por cenário, mediana. O teste de 10 minutos (`soak`) tem 1 repetição.
- Código medido: a pasta principal no estado em que estava, incluindo o que não tinha commit (commit `2a8ec94`, só para a medição; não vai no patch).
- **Ruído entre sessões:** o mesmo código mudou até 2x entre horários (abrir a thread longa deu 832 ms numa sessão e 1644 ms na outra). Por isso cada rodada compara antes e depois na mesma sessão (A/B).
- O M3 também gasta mais tempo por operação quando está menos ocupado: um `structuredClone` do estado levou ~3,3 ms em sequência e 8 a 10 ms com pausas de 55 ou 160 ms entre um e outro (script avulso, não versionado). Métricas "tempo por operação" precisam ser lidas junto com CPU total e tempo por segundo.
- `cpu*%` vem de `app.getAppMetrics()`, tratado como percentual da máquina toda (suposição, não conferida com outra ferramenta). Os valores servem para comparar entre si.
- `ipcMBPerS` é estimado pelo tamanho do estado vezes o número de envios.
- A leitura de `typing` é bimodal neste Mac (chat curto entre 1,3 e 4,3 ms de JS no mesmo código).

## Gargalos da linha de base, em ordem

1. **Inicialização:** 3,7 s até a interface; 3,1 s eram a checagem do agente Antigravity (`agy -p /usage`, que confirma o login). Claude levava 15 ms e Codex 9 ms.
2. **Abrir thread longa:** 832 ms, com 600 mensagens e ~26,8 mil nós montados de uma vez.
3. **Estado inteiro por IPC:** com 30 threads, 17,9 envios/s, ~60 MB/s e 74 ms/s do processo principal presos em `webContents.send`.
4. **Gravação do estado:** ~9 ms síncronos por gravação, 36 por minuto sob carga.
5. **Digitar em thread longa:** 9,4 ms de JS por tecla (chat curto: 2,8 ms).

Ocioso (0,6% de CPU, ~420 MB) e digitar sob carga (1,5 ms) estavam bons.

## Rodada 1 — a janela não espera a checagem dos agentes (`0d807bd`)

O app usa a última lista de agentes salva (`agents-cache.json`) e refaz a checagem em segundo plano (`src/main/agents-cache.ts`, 3 testes).

| cenário · métrica | base | rodada 1 | Δ |
| --- | ---: | ---: | ---: |
| inicialização · estado carregado (ms) | 3382 | 217 | −94% |
| inicialização · janela criada (ms) | 3511 | 337 | −90% |
| inicialização · pronta para mostrar (ms) | 3601 | 424 | −88% |
| inicialização · interface pronta (ms) | 3747 | 585 | −84% |

Limites: na primeira abertura de todas (sem cache) a espera continua. Nos primeiros ~3 s a lista de agentes é a da última detecção; se um login mudou, ela se corrige sozinha. A base não lia o arquivo de cache, então o número dela é o de uma abertura normal de hoje.

## Rodada 2 — conversa longa abre pelas últimas 60 mensagens (`20b8ba8`)

Botão "Mostrar anteriores (N)" carrega mais 120 e mantém a posição da leitura (`message-window.ts`, `useMessageWindow.ts`, 4 testes). Conferido numa instância separada: abre no fim com 60 linhas, um clique leva a 180 sem pular, cliques seguidos carregam as 600 e o botão some.

| cenário · métrica | antes (A/B) | rodada 2 | Δ |
| --- | ---: | ---: | ---: |
| thread de 600 msgs · abrir (ms) | 1644 | 131 | −92% |
| thread de 600 msgs · abrir, pior (ms) | 1784 | 157 | −91% |
| thread de 600 msgs · fechar (ms) | 154 | 86,2 | −44% |
| linhas montadas | 600 | 60,0 | −90% |
| nós no DOM | 26797 | 3938 | −85% |
| digitar na thread longa · JS p50 (ms) | 8,70 | 1,70 | −80% |
| digitar na thread longa · JS p95 (ms) | 12,3 | 2,00 | −84% |
| digitar na thread longa · quadro p50 (ms) | 14,2 | 8,30 | −42% |
| digitar na thread longa · quadro p95 (ms) | 20,1 | 9,60 | −52% |
| digitar no chat curto · JS p50 (ms) | 2,10 | 1,30 | −38% |
| digitar no chat curto · quadro p95 (ms) | 15,5 | 16,1 | +4% |

"Antes" aqui é o código da rodada 1 medido na mesma sessão. Contra a base original, abrir caiu de 832 para 131 ms. O quadro p95 do chat curto pareceu pior contra a base, mas no A/B ficou dentro do ruído.

Efeito visível: as mensagens antigas só entram na tela (e só podem ser selecionadas ou copiadas dali) depois do clique no botão. O chat geral (`GeneralChat.tsx`) não foi medido nem alterado.

## Rodada 3 — envios de estado espaçados conforme o custo (`state-push.ts`)

Enquanto as mudanças não param, a pausa depois de um envio é 25 vezes o que ele custou, até 150 ms. Depois de um momento parado, a mudança continua saindo em 40 ms, e voltar à janela envia na hora. 3 testes novos.

| cenário · métrica | antes (A/B) | rodada 3 | Δ |
| --- | ---: | ---: | ---: |
| load5 · CPU principal (%) | 0,90 | 0,90 | 0% |
| load5 · CPU renderer (%) | 3,50 | 3,10 | −11% |
| load5 · CPU total (%) | 5,15 | 4,90 | −5% |
| load5 · memória total (MB) | 458 | 433 | −6% |
| load5 · envios de estado/s | 9,00 | 6,15 | −32% |
| load5 · IPC (MB/s) | 26,7 | 18,2 | −32% |
| load5 · principal preso enviando (ms/s) | 44,2 | 44,8 | +1% |
| load5 · tempo por envio (ms) | 4,94 | 7,36 | +49% |
| load5 · atraso do event loop p99 (ms) | 10,6 | 14,1 | +33% |
| load5 · atraso do event loop máx (ms) | 15,3 | 19,6 | +28% |
| load5 · gravação em disco, cada (ms) | 8,34 | 11,0 | +32% |
| load30 · CPU principal (%) | 1,30 | 1,00 | −23% |
| load30 · CPU renderer (%) | 6,50 | 3,60 | −45% |
| load30 · CPU total (%) | 8,60 | 5,45 | −37% |
| load30 · memória total (MB) | 460 | 509 | +11% |
| load30 · envios de estado/s | 17,9 | 6,25 | −65% |
| load30 · IPC (MB/s) | 59,9 | 20,9 | −65% |
| load30 · principal preso enviando (ms/s) | 75,4 | 45,4 | −40% |
| load30 · tempo por envio (ms) | 4,21 | 7,24 | +72% |
| load30 · atraso do event loop p99 (ms) | 10,7 | 14,0 | +30% |
| load30 · atraso do event loop máx (ms) | 17,8 | 20,3 | +14% |
| load30 · gravação em disco, cada (ms) | 8,23 | 11,2 | +36% |

| cenário · métrica | antes (A/B) | rodada 3 | Δ |
| --- | ---: | ---: | ---: |
| digitar sob carga · JS p50 (ms) | 1,60 | 2,30 | +44% |
| digitar sob carga · JS p95 (ms) | 2,70 | 3,40 | +26% |
| digitar sob carga · quadro p50 (ms) | 8,20 | 7,70 | −6% |
| digitar sob carga · quadro p95 (ms) | 11,8 | 14,9 | +26% |

**Por que foi mantida:** com 30 threads, a CPU total caiu 37%, a do renderer 45% e o IPC 65%.

**O que piorou:** o p99 do event loop subiu ~3,5 ms, o máximo ~3 a 4 ms, e o JS por tecla sob carga foi de 1,6 para 2,3 ms (o quadro p50 não piorou; o p95 foi de 11,8 para 14,9 ms, dentro da variação). O tempo por envio e por gravação também subiu. A explicação provável é o processador rodando mais devagar por estar menos ocupado (ver Método), porque o trabalho por envio é o mesmo; isso é uma inferência, não foi isolado dentro do app. Todos os atrasos ficaram abaixo de um quadro de 60 Hz (16,7 ms), exceto o máximo do loop (~20 ms). Além disso, durante streaming pesado uma atualização da tela pode chegar até ~150 ms depois. Para desfazer, reverta só o commit da rodada 3.

## Resultado final contra a base

`startup`, `idle`, `typing`, `longlist` e `soak` foram medidos de novo com o código final; `load5`, `load30` e `typing-load` vêm da rodada 3.

| cenário · métrica | base | final | Δ |
| --- | ---: | ---: | ---: |
| inicialização · estado carregado (ms) | 3382 | 207 | −94% |
| inicialização · janela criada (ms) | 3511 | 324 | −91% |
| inicialização · pronta para mostrar (ms) | 3601 | 415 | −88% |
| inicialização · interface pronta (ms) | 3747 | 578 | −85% |
| ocioso · CPU total (%) | 0,60 | 0,60 | 0% |
| ocioso · memória total (MB) | 423 | 418 | −1% |
| ocioso · event loop p99 (ms) | 6,93 | 9,45 | +36% |
| 5 threads · CPU total (%) | 5,70 | 4,90 | −14% |
| 5 threads · IPC (MB/s) | 26,4 | 18,2 | −31% |
| 30 threads · CPU renderer (%) | 6,40 | 3,60 | −44% |
| 30 threads · CPU total (%) | 8,50 | 5,45 | −36% |
| 30 threads · IPC (MB/s) | 59,9 | 20,9 | −65% |
| 30 threads · principal preso enviando (ms/s) | 74,1 | 45,4 | −39% |
| 30 threads · event loop p99 (ms) | 10,6 | 14,0 | +31% |
| abrir thread de 600 msgs (ms) | 832 | 126 | −85% |
| digitar na thread longa · quadro p50 (ms) | 15,1 | 8,10 | −46% |
| digitar no chat curto · quadro p50 (ms) | 8,10 | 7,30 | −10% |
| digitar sob carga · JS p50 (ms) | 1,50 | 2,30 | +53% |
| 10 min de carga · CPU total (%) | 8,00 | 5,30 | −34% |
| 10 min · crescimento do heap principal (MB/min) | 0,25 | 0,01 | −96% |
| 10 min · crescimento do heap renderer (MB/min) | 0,24 | 0,17 | −28% |
| 10 min · crescimento de nós no DOM (/min) | -56,86 | -57,47 | +1% |

- **Event loop p99 ocioso:** a tabela mostra piora, mas no A/B da mesma sessão a base deu 9,47 ms e o código final 9,91 ms (empate). Era a sessão.
- **Digitação:** o primeiro A/B (`ab-base`/`ab-head`) mostrou o chat curto pior (1,8 → 3,6 ms). Repetido com 5 repetições e ordem invertida, o resultado se inverteu:

| cenário · métrica | código da base | código final | Δ |
| --- | ---: | ---: | ---: |
| chat curto · JS p50 (ms) | 4,10 | 2,80 | −32% |
| chat curto · JS p95 (ms) | 6,00 | 5,10 | −15% |
| thread longa · JS p50 (ms) | 9,60 | 4,60 | −52% |
| thread longa · quadro p50 (ms) | 15,4 | 7,70 | −50% |
| thread longa · quadro p95 (ms) | 20,0 | 11,4 | −43% |

- **Memória:** o heap cresceu 0,01 MB/min no principal e 0,17 MB/min no renderer (base: 0,25 e 0,24), com nós de DOM estáveis ou caindo. Não há sinal de vazamento relevante em 10 minutos; isso não cobre um dia inteiro de uso, nem terminais, navegador interno ou acesso remoto, que os cenários não exercitam.

## Descartado ou não tentado, e por quê

Nenhuma mudança implementada precisou ser revertida. Itens do plano que ficaram de fora:

- **Gravação assíncrona do estado:** no `perf-bench` com 2,18 MB, `stringify` leva 1,09 ms, a gravação inteira 2,38 ms e o clone de um envio 3,46 ms. Só a parte de escrita (~1,3 ms em Node) sairia da thread principal, com risco na gravação ao fechar o app. O envio era o custo maior. Não implementado nem medido no app.
- **Criar a janela antes dos conectores:** `startConnectors` custava ~40 ms; a espera estava na detecção dos agentes.
- **Rascunhos fora do estado do `App`, `memo` no `Chat`:** depois da rodada 2, digitar na thread longa ficou abaixo de um quadro. Não implementado.
- **Debounce do trabalho ao focar a janela:** nenhum cenário mede o foco, então não há número que justifique a mudança.
- **Parar envios sem cliente remoto:** o servidor remoto já só envia a clientes conectados.

## Próximas propostas, por prioridade

Os ganhos são estimativas a partir das medições acima; nenhuma foi implementada.

1. **IPC incremental** (mandar só o projeto ou a thread que mudou): é a maior fonte restante sob carga (~45 ms/s do principal e ~21 MB/s com 30 threads). Ganho estimado: queda de mais de 90% no volume e boa parte desses 45 ms/s. Permitiria também voltar a envios frequentes sem o limite de 150 ms. Mudança grande (versão do estado, ressincronização, acesso remoto).
2. **Gravação por partes** (um arquivo por projeto ou SQLite): hoje cada gravação refaz o estado inteiro (~2 MB/s de disco sob carga, 8 a 11 ms por vez), e o custo cresce com o histórico. Ganho estimado: gravações abaixo de 1 a 2 ms. Exige migração e cuidado com perda de dados.
3. **Gravação em um worker:** passo menor que o item 2, mas transferir o estado ao worker também clona (~3,5 ms), então o ganho tende a ser pequeno. Medir antes.
4. **Medir o que ficou de fora:** terminais com saída intensa, navegador interno, acesso remoto/espelho no celular, foco da janela e chat geral. Podem ser a origem de engasgos que estes cenários não veem.
5. **Janela de mensagens no chat geral**, se a medição mostrar o mesmo padrão; **virtualização real** só se alguém carregar centenas de mensagens antigas com frequência.

Arquivos acima de 400 linhas: nenhum em `src/` ou `scripts/`. Perto do limite: `src/main/engine.ts` (368) e `src/shared/types.ts` (370).

## Como rodar as medições

Na pasta do projeto (detalhes em `scripts/perf/README.md`):

```sh
npm run perf -- --label antes                    # cenários de 3 repetições (~17 min)
npm run perf -- --label antes --scenarios soak   # memória, 10 min
npm run perf -- --label depois
npm run perf:compare -- antes depois             # --changed mostra só o que mudou
```

Uma janela de teste aparece sem pegar o foco; não a cubra nem minimize. Compare execuções feitas em sequência e, se um número surpreender, repita com `--reps 5` e em ordem invertida. Os dados desta análise estão em `docs/analise/perf-data/`.
