# Coordenador fecha threads concluídas

## Por quê
Muitas threads ficam "Pendente" ou "Aguardando você" só porque esperam revisão humana.
O usuário revisa depois de qualquer jeito; se faltar algo, pede ao coordenador, que
reabre a thread. A lista precisa separar o que realmente precisa do usuário do que só
terminou.

## Metas
- Revisar/testar/conferir não segura mais a thread.
- O coordenador decide, na síntese, se cada thread com pendência fecha ou fica.
- "Precisa de você" só para: pergunta/decisão, aprovação, login, falha/interrupção,
  ou pendência que o coordenador manteve (com motivo).
- Reabrir uma thread fechada por mensagem ao coordenador funciona e está nas regras.

## Não-metas
- Nenhuma opção nas configurações (sempre ligado).
- Reabrir threads arquivadas (mais de 7 dias) pelo coordenador.

## Anti-metas
- Fechar sozinho uma thread que tem pergunta real, aprovação ou bloqueio.
- Perder a informação de "o que conferir".

## Abordagens
- A: só regras fixas (linha CONFERIR:, "validar" deixa de virar pergunta). Barato, mas
  sem julgamento do coordenador.
- **B (escolhida):** A + a síntese do coordenador devolve quais threads com PENDENTE
  fecham e quais ficam.
- C: fechar tudo sem julgamento. Descartada: esconderia bloqueios reais.

## Desenho
1. **Fim da thread** (`coordinator.ts`, `threadEnding`): nova linha opcional
   `CONFERIR: <o que vale o usuário olhar>`, que não segura a thread. PENDENTE fica só
   para bloqueio real (acesso negado, decisão que falta, algo que não deu para fazer).
   `settle.ts` guarda CONFERIR em `t.review`; thread sem PENDENTE fecha como hoje.
2. **Detecção de decisão** (`ask-detect.ts`): "validar"/"conferir"/"revisar"/"testar"
   deixam de virar pergunta aberta.
3. **Síntese** (`buildSynthesisPrompt` + `synthesis.ts`): o JSON ganha
   `close: [{threadTitle, review}]` e `keep: [{threadTitle, reason}]` para threads com
   PENDENTE. `close` → `pending` vira `review`, `resolved = true`, nota "Fechada pelo
   coordenador". `keep` → continua pendente, com `reason` mostrado como "Precisa de você".
   Sem resposta para uma thread: fica como está (seguro).
4. **Lista** (`ThreadCard`, `Overview`): rótulo "Precisa de você" para os casos da meta;
   concluída com `review` mostra "Concluída · conferir" e recolhe com as resolvidas.
5. **Reabrir** (`coordinator-rules.ts`): a regra de `forward` cita threads concluídas e
   fechadas pelo coordenador; o texto da thread no prompt mostra "fechada, pode reabrir".

## Fica com o construtor
Nomes exatos dos campos, formato do texto de cada linha na síntese, testes.
