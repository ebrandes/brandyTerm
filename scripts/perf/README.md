# Medição de desempenho

Mede o app desta pasta (build de produção) numa instância separada, com `BRANDY_USER_DATA`
temporário e dados sintéticos. Não lê os dados reais, não chama agentes e não toca no app aberto.
A instância roda escondida: nenhuma janela, nenhum foco tomado e, no macOS, nenhum ícone no Dock.
Com `--show` a janela aparece (sem roubar o foco); aí não cubra nem minimize durante a execução.

Tempos do modo escondido só se comparam entre si, nunca com medições feitas com janela (inclusive
as antigas, sem o campo `hidden` no JSON). Um mesmo `--label` não mistura os dois modos.

```sh
npm run perf -- --label antes                      # todos os cenários, 3 repetições (~17 min)
npm run perf -- --label antes --scenarios soak     # memória por 10 min (--soak-min muda a duração)
npm run perf -- --label x --scenarios typing,longlist --reps 1 --no-build
npm run perf:compare -- antes depois               # tabela markdown; --changed mostra só o que mudou
node scripts/perf/seed-state.ts /tmp/estado.json   # só o estado sintético
node scripts/perf-bench.ts /tmp/estado.json        # custo de stringify, clone e escrita
```

Resultados em `docs/analise/perf-data/<label>.json`: `median` (mediana das repetições),
`p95` (de todas as amostras) e `runs` (mediana de cada repetição, que mostra o ruído).
Na comparação, `melhor`/`pior` exige mais de 10% e repetições sem sobreposição.

## Capturas de tela sem janela

`BRANDY_HIDDEN=1` só vale junto com `BRANDY_USER_DATA` (o app do usuário não é afetado):

```sh
npm run build
BRANDY_HIDDEN=1 BRANDY_USER_DATA=/tmp/brandy-shot \
  "$(node scripts/perf/electron-bin.ts)" . --remote-debugging-port=9333
```

No macOS, `electron-bin.ts` devolve uma cópia do Electron que nunca aparece no Dock (com o binário
normal o ícone pisca na abertura).

A captura sai por `Page.captureScreenshot` na porta escolhida (ou por `BRANDY_PERF_SHOTS`, com
`BRANDY_PERF=1`). Encerre só o processo que você abriu.

## Links de arquivo

`node scripts/shot-file-link.ts` (depois de `npm run build`) sobe uma instância escondida com dados
fictícios e grava `docs/analise/file-link-menu.png`: links no chat, um caminho inexistente marcado e o
menu de contexto aberto. Grava também a prévia aberta pelo resumo (`-md`, `-image`, `-pdf`, `-none`):
anterior/próximo, zoom e o aviso de tipo sem prévia. O zoom do PDF sai no log, lido do visor: na captura
o visor assume o tamanho da janela inteira.

## Cenários

| cenário | o que faz |
| --- | --- |
| `startup` | tempo desde o início do processo até cada etapa e até a interface pintada |
| `idle` | 65 s parado, com 4 projetos e ~120 threads |
| `load5`, `load30` | N threads sintéticas mandando 2 eventos por segundo cada, uma delas aberta |
| `typing` | 150 caracteres no campo, no chat do projeto (40 mensagens) e numa thread de 600 |
| `typing-load` | 250 caracteres numa thread em execução, com 10 threads transmitindo |
| `longlist` | abre e fecha 6 vezes a thread de 600 mensagens |
| `soak` | carga de 10 threads com dados de tamanho fixo, GC antes de cada amostra; inclinação do heap |

## Métricas

- `cpu*%`: percentual de `app.getAppMetrics()` (relativo à máquina toda, não a um núcleo).
- `loop*Ms`: atraso do event loop do processo principal.
- `ipcSendMsPerS`: tempo do principal preso em `webContents.send('state')`.
  `ipcMBPerS` é estimado pelo tamanho do último estado gravado.
- `diskBlockMs*`: tempo do principal preso gravando o estado.
- `typing.js*`: tecla até o React aplicar e o layout calcular; `frame*` inclui esperar o quadro.

Se a máquina estiver ocupada, os números sobem: compare execuções feitas em sequência.
