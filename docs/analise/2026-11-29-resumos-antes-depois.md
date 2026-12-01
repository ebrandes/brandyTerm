# Resumos legíveis no coordenador: antes e depois (2026-11-29)

Objetivo: entender o resultado de uma thread sem abri-la: o que mudou, onde, se foi verificado, o que falta, o que depende de você e o que fazer depois.

Os textos de "antes" são reais, do estado local do app (alguns encurtados com "…"). Os de "depois" são **ilustrativos**: reescritos à mão com o formato novo, a partir dos mesmos fatos. Nenhum modelo rodou com os prompts novos. As linhas dos cartões de "depois" saíram do extrator real (`threadSummary` e `summaryLines`) aplicado a esses textos.

## O que mudou no formato

- Resposta final da thread, relatório e síntese usam os mesmos rótulos, só quando há conteúdo: **O que mudou, Onde, Verificado, Falta, Precisa de você, Próximo passo**. O relatório mantém **Decidido**, que alimenta a memória.
- A linha `RESUMO:` passa a pedir "o que mudou e se foi verificado".
- O cartão do coordenador (desktop e celular) mostra, abaixo do resumo, **Precisa de você** e **Falta**, extraídos do texto da thread sem outra chamada ao modelo. "Precisa de você" some quando o pedido já foi respondido.
- A síntese recebe de cada thread no máximo 900 caracteres do início e 1500 do fim.

## Exemplo 1: modal ao remover conta

**Antes, cartão:**

> Remover uma conta Claude agora exige confirmação numa modal, e typecheck, build e os 1912 testes passam.

O cartão não dizia que faltava commit, que o visual e o Windows não foram conferidos, nem que cabia a você testar.

**Antes, resposta da thread** (6 itens, 1398 caracteres; trecho):

> - **Reaproveitamento:** movi a confirmação dos conectores para `components/ConfirmRemove.tsx`, … com as classes e cores de tema que já existiam. …
> - **Clique real:** num Electron escondido com API falsa, cancelar, Esc e clique fora não fizeram nenhuma chamada. … Encerrei os processos e apaguei os arquivos desse teste.
> - **Entrega:** a mudança é só no renderer, feita direto na pasta e sem commit; nenhum arquivo alterado chega a 400 linhas. …

**Depois, resposta da thread (ilustrativa):**

> - **O que mudou:** remover uma conta Claude agora pede confirmação; Cancelar, Esc e clique fora não alteram nada. A confirmação dos conectores passou a fechar do mesmo jeito.
> - **Onde:** `components/ConfirmRemove.tsx`
> - **Verificado:** `typecheck`, `build` e `npm test` (1912/1912) passam; clique simulado com dados falsos. Visual e Windows não verificados.
> - **Falta:** commit.
> - **Precisa de você:** testar no app, no Mac e no Windows, se a janela de confirmação aparece e está legível.
> - **Próximo passo:** depois do teste, pedir o commit.
>
> RESUMO: Remover uma conta agora pede confirmação; testes passam, mas o visual não foi conferido.

**Depois, cartão:**

> Remover uma conta agora pede confirmação; testes passam, mas o visual não foi conferido.
> 
> **Precisa de você:** testar no app, no Mac e no Windows, se a janela de confirmação aparece e está legível.
> 
> **Falta:** commit.

**Depois, síntese do coordenador (ilustrativa):**

> Remover uma conta agora pede confirmação.
>
> - **O que mudou:** nada é apagado sem clicar em **Remover**; vale também para os conectores.
> - **Verificado:** testes e build passam; visual e Windows não verificados.
> - **Precisa de você:** testar no app.
> - **Próximo passo:** peça o commit depois do teste.

## Exemplo 2: arrastar arquivos para o chat

**Antes, cartão** (um parágrafo, igual à linha "Feito" do relatório):

> arrastar arquivos já anexava no coordenador e nas threads (com arraste simulado), então a falha relatada não se reproduziu. Corrigi o realce preso, a pasta que virava anexo quebrado e a falta de proteção fora do chat; typecheck, build e `npm test` (1806/1806) passam. Falta testar com arraste real no Finder/Explorer, o envio ao agente e o aviso do Antigravity.

**Depois, resposta da thread (ilustrativa):**

> - **O que mudou:** corrigi o realce que ficava preso, a pasta que virava anexo quebrado e o arquivo solto fora do chat. A falha relatada não se reproduziu: arrastar já anexava.
> - **Onde:** `src/renderer/src/dropped-files.ts`, `attach.ts`, `components/Chat.tsx`
> - **Verificado:** `typecheck`, `build` e `npm test` (1806/1806) passam, com arraste simulado. Arraste real não verificado.
> - **Falta:** arraste real pelo Finder/Explorer e envio ao agente; commit.
> - **Precisa de você:** testar no app arrastando arquivos e enviando ao agente.
> - **Próximo passo:** se ainda falhar, dizer onde soltou e de qual programa veio o arquivo.
>
> PENDENTE: confirmar com arraste real e envio ao agente
> RESUMO: Corrigi três falhas no arraste de arquivos; a falha relatada não se reproduziu e falta o teste real.

**Depois, cartão:**

> Corrigi três falhas no arraste de arquivos; a falha relatada não se reproduziu e falta o teste real.
> 
> **Precisa de você:** testar no app arrastando arquivos e enviando ao agente.
> 
> **Falta:** confirmar com arraste real e envio ao agente

## Exemplo 3: chat geral cria projetos

**Antes, cartão:**

> O chat geral foi corrigido e cria projetos com confirmação, aguardando sua aprovação em "Aplicações"; em relação ao plano, também recusei nomes do modelo que escolheriam outra pasta e ajustei um teste à nova regra de citação. · Aplicação aprovada por você

Metade era ruído sobre o plano interno, e "aguardando sua aprovação" continuou na tela depois de aprovado. O ruído vinha da instrução "diga no RESUMO" quando o plano precisava de correção; agora o desvio vai num item da resposta.

**Depois, resposta da thread (ilustrativa):**

> - **O que mudou:** o chat geral responde qualquer assunto e cria projetos novos, sempre depois da sua confirmação.
> - **Verificado:** `typecheck`, `build` e `npm test` (1717/1717) passam. Modelo real e interface não verificados.
> - **Falta:** aplicar a mudança.
> - **Precisa de você:** aprovar na fila (o app reinicia) e testar no app: uma pergunta comum não mostra botão de projeto; "cria um projeto teste-x" pede confirmação.
> - **Próximo passo:** repetir os testes no Windows.
>
> RESUMO: O chat geral responde qualquer assunto e cria projetos com confirmação; testes passam, falta testar no app.

**Depois, cartão** (antes da aprovação):

> O chat geral responde qualquer assunto e cria projetos com confirmação; testes passam, falta testar no app.
> 
> **Precisa de você:** aprovar na fila (o app reinicia) e testar no app: uma pergunta comum não mostra botão de projeto; "cria um projeto teste-x" pede confirmação.
> 
> **Falta:** aplicar a mudança.

Depois de respondido o pedido, a linha **Precisa de você** sai. A linha **Falta** e o texto do `RESUMO:` são o que a thread escreveu e não são reescritos, por isso o `RESUMO:` não deve citar a aprovação.

## Tamanho dos prompts

Medido com `scripts/prompt-size.ts --memory <cópia fixa da memória>`, a mesma cópia antes e depois. Tokens são estimados em chars/3,5.

| prompt | antes: chars | antes: tokens | depois: chars | depois: tokens | variação (chars) |
|---|---|---|---|---|---|
| arquivo de memória usado | 6807 | 1945 | 6807 | 1945 | 0 |
| coordenador claude: turno de sessão nova (system + mensagem) | 17164 | 4904 | 17164 | 4904 | 0 |
| coordenador claude: turno retomado (só a mensagem nova) | 4409 | 1260 | 4409 | 1260 | 0 |
| coordenador claude: 20 turnos, soma das mensagens novas + system 1x | 100935 | 28839 | 100935 | 28839 | 0 |
| coordenador claude: 20 turnos, input reenviado com o histórico (total) | 1180990 | 337426 | 1180990 | 337426 | 0 |
| coordenador claude: média de input por turno na sessão de 20 | 59050 | 16871 | 59050 | 16871 | 0 |
| coordenador codex: turno de sessão nova (system + mensagem) | 17166 | 4905 | 17166 | 4905 | 0 |
| coordenador codex: turno retomado (só a mensagem nova) | 11745 | 3356 | 11745 | 3356 | 0 |
| coordenador codex: 20 turnos, soma das mensagens novas + system 1x | 240321 | 68663 | 240321 | 68663 | 0 |
| coordenador codex: 20 turnos, input reenviado com o histórico (total) | 2574870 | 735677 | 2574870 | 735677 | 0 |
| coordenador codex: média de input por turno na sessão de 20 | 128744 | 36784 | 128744 | 36784 | 0 |
| thread claude: prompt | 7637 | 2182 | 7731 | 2209 | +94 (+1,2%) |
| thread claude: prompt + memória que precisa ler | 7637 | 2182 | 7731 | 2209 | +94 (+1,2%) |
| thread codex: prompt | 7610 | 2174 | 7704 | 2201 | +94 (+1,2%) |
| thread codex: prompt + memória que precisa ler | 7610 | 2174 | 7704 | 2201 | +94 (+1,2%) |
| thread antigravity: prompt | 6250 | 1786 | 6396 | 1827 | +146 (+2,3%) |
| thread antigravity: prompt + memória que precisa ler | 6250 | 1786 | 6396 | 1827 | +146 (+2,3%) |
| fase de plano (claude): prompt | 6570 | 1877 | 6631 | 1895 | +61 (+0,9%) |
| fase de plano (claude): prompt + memória que precisa ler | 6570 | 1877 | 6631 | 1895 | +61 (+0,9%) |
| execução de plano (claude): prompt sem o plano | 7830 | 2237 | 7961 | 2275 | +131 (+1,7%) |
| síntese: parte fixa (sem threads nem memória) | 1662 | 475 | 1657 | 473 | −5 (−0,3%) |
| síntese: 3 threads (1400, 1800 e 5000 chars), sem memória | 10070 | 2877 | 7441 | 2126 | −2629 (−26,1%) |
| relatório curto: prompt | 249 | 71 | 421 | 120 | +172 (+69,1%) |
| relatório completo: prompt | 288 | 82 | 450 | 129 | +162 (+56,3%) |

Prefixo comum entre dois estados diferentes (a parte que o cache reaproveita):

| prompt | antes: chars | antes: tokens | depois: chars | depois: tokens | variação (chars) |
|---|---|---|---|---|---|
| coordenador claude | 7344 | 2098 | 7344 | 2098 | 0 |
| coordenador codex | 7346 | 2099 | 7346 | 2099 | 0 |
| thread claude | 3316 | 947 | 3410 | 974 | +94 (+2,8%) |
| thread codex | 3289 | 940 | 3383 | 967 | +94 (+2,9%) |
| thread antigravity | 1929 | 551 | 2075 | 593 | +146 (+7,6%) |
| fase de plano | 2249 | 643 | 2310 | 660 | +61 (+2,7%) |

- **Coordenador:** igual; as regras fixas e o formato de resposta não foram tocados.
- **Threads:** de +0,9% a +2,3% por prompt. O texto novo fica na parte fixa, antes de `Projeto:`, e o prefixo comum cresceu junto.
- **Síntese:** a parte fixa encolheu; com 3 threads, uma delas longa, o total caiu 26%.
- **Relatório:** é a exceção em percentual: +172 e +162 caracteres (cerca de 49 e 47 tokens), pelos rótulos novos. É um texto curto enviado a uma sessão que já carrega a conversa da thread.

O efeito no cache real do provedor não foi medido.

## Limites

- Falta ver, com o app reiniciado, se os modelos seguem o formato.
- Sem rótulo reconhecido, o cartão mostra só o resumo, como antes. Mensagens antigas não mudam.
- O campo "Verificado" não virou campo próprio do cartão: fica na linha `RESUMO:` e no relatório.
