# Fila de threads por memória — Fase 1

## Por quê
O limite fixo de 4 threads por projeto existe para proteger a memória, mas segura threads que caberiam
e não olha a máquina inteira (3 projetos = 12 threads). Queremos rodar quantas couberem, decidindo pela
memória real, e mostrar por que uma thread espera.

## Objetivos
- Sem teto fixo: uma thread nova começa enquanto a máquina tiver folga de memória.
- Decisão global da máquina (todos os projetos juntos); cada máquina remota decide por si.
- Início escalonado: uma por vez, esperando a anterior mostrar seu consumo.
- Indicador de memória visível e motivo da espera no selo "na fila".
- Memória crítica: o Gerente avisa no chat e aponta a thread mais pesada, com botão
  "Interromper e retomar depois". Só o usuário interrompe.

## Não-objetivos (Fase 2)
- Peso aprendido por agente/nível/projeto.
- Modelo do Gerente ordenando a fila ou evitando threads na mesma área do código.
- Congelar processos.

## Anti-objetivos
- Interromper ou cancelar thread sozinho.
- Soltar várias threads de uma vez num momento de folga e estourar a memória logo depois.
- Ler a memória do Mac por `os.freemem()` (ignora o cache e mostra quase nada livre).

## Abordagens
- **Em duas fases (escolhida):** regras fixas agora, aprendizado e modelo depois, calibrados com dados reais.
- Tudo de uma vez: entrega maior e mais lenta para testar.
- Agente com modelo decidindo cada início: lento, caro, erra mais que a conta de memória.

## Como (decidido)
- **Medição** (módulo novo no main, sem tick próprio além do da fila):
  - Mac: `sysctl -n kern.memorystatus_level` (% disponível segundo o sistema).
  - Windows: `os.freemem()/os.totalmem()`. Linux: `MemAvailable` de `/proc/meminfo`.
  - Memória por thread: RSS da árvore de processos do agente, somando `rss` ao `ps` e
    `WorkingSetSize` ao `Get-CimInstance` já usados em `life-probe.ts` / `shared/proc-tree.ts`.
- **Admissão** (`thread-pump.ts`): sai `MAX_ACTIVE_THREADS`; começa a próxima se
  disponível ≥ reserva + peso estimado e nenhuma thread está "aquecendo".
  - Reserva (minha escolha): o maior entre 15% da RAM e 2 GB. Peso estimado fixo: 1 GB.
  - Aquecimento (minha escolha): 30 s após o início, ou antes se a memória da thread parar de subir.
  - Com fila parada por memória, reavaliar a cada 10 s (só enquanto houver thread na fila).
  - Crítico (minha escolha): disponível < 8% → aviso do Gerente + botão.
  - Mantém o que já existe: `after`, retomada de threads concluídas com mensagem, segundo plano não ocupa vaga.
- **Limites por turno continuam:** o coordenador ainda cria no máximo 4 tasks por plano e uma thread
  abre no máximo 4 por turno (constante renomeada, ex.: `MAX_TASKS_PER_TURN`). Textos dos prompts e da
  ferramenta `open_thread` deixam de prometer "até 4 em paralelo".
- **Tela:** indicador de memória (barra lateral/topo) com tooltip por thread; selo "na fila" com motivo:
  "memória cheia", "iniciando outra", "espera 'X'".
- **Ajuste:** reserva configurável nas configurações, com o padrão acima.

## Fica para quem constrói
- Onde exatamente fica o indicador e seu visual (seguir o estilo atual, sem toasts).
- Formato do estado compartilhado do motivo de espera.
- Testes: admissão pura testável com medição falsa; parsers de `ps`/PowerShell com amostras.
- Respeitar o limite de 400 linhas (`types.ts` e `engine.ts` estão no limite: extrair antes).
