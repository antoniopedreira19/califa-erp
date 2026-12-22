# 338 — Devolver a errata desfazendo: os números voltam ao que eram

**Data:** 2026-12-21
**Status:** aceita e implementada em 21/12/2026 (migration aplicada no mesmo dia). · **revisada em 2026-12-21** pela [342](342-erratas-devolvidas-numa-faixa-propria.md): a errata desfeita não sai mais da fila; vai para a faixa "Erratas devolvidas" até a correção.
**Quem decidiu:** Tiago, pelo protótipo "Reprovar errata" (v4 e v5, 20 e 21/12/2026).
**Protótipo:** https://claude.ai/artifact/KuobHYMorowWNokdHTrazr (v5)
**Revê:** [333](333-devolver-errata.md) (que descartou desfazer por causa da PP).
**Relaciona-se com:** [030](030-errata-na-planilha-e-a-linha-vermelha.md) (linha vermelha),
[159](159-errata-pronta-para-envio.md) (errata pronta), [162](162-organizar-a-planilha-do-job-na-errata.md)
(organização), [219](219-os-tres-meses-do-trimestre.md) (mês pela errata), [233](233-producao-altera-parametros-do-job-pela-errata.md)
(parâmetros), [252](252-errata-renomeia-o-item.md) (nome do item com PP), [279](279-nota-parcial-do-novo-faturamento-destrava-edicao-por-valor.md)
e [337](337-errata-de-remanejamento-depois-do-envio.md) (a fronteira do faturamento).
**Migration:** `20261221880001_devolver_errata_desfazendo.sql`.

## O problema

Na 333 o financeiro devolve a errata com motivo, mas os números dela continuam valendo. Se a errata
estava errada, o job segue com o número errado até a correção chegar, e quem lê o job não sabe qual vale.

## A regra

No pop-up "Devolver errata" (fila e revisão da abertura), "Os números da errata":

| Escolha | O que acontece |
|---|---|
| **Continuam valendo** | A 333, sem mudança. |
| **Voltam ao que eram** | Tudo o que as erratas da revisão mudaram volta, e o job vai para a faixa "Erratas devolvidas" até a correção (342; até ali ele saía da fila). |

O que volta (Tiago, 21/12/2026: "tudo"):

| # | O que a errata fez | Como volta |
|---|---|---|
| 1 | Alterou uma linha | Os números e o tipo de antes da **primeira** errata da revisão |
| 2 | Alterou uma linha que já tem PP acima do orçado de antes | Volta assim mesmo; a linha fica acima do orçado (a prévia avisa) |
| 3 | Criou uma linha, sem PP | A linha sai |
| 4 | Criou uma linha, com PP | Vira **linha vermelha** (só realizado) e fica |
| 5 | Cancelou uma linha | Volta a valer, com os números de antes |
| 6 | Organização: nomes, agrupamento novo, agrupamento removido, item movido | Volta. Agrupamento novo que ficou vazio sai |
| 7 | Ordem das linhas | **Não volta**: o sistema não guarda a de antes |
| 8 | Renomeou item que já tem PP no financeiro | Fica com o nome novo (a regra da 252) |
| 9 | Parâmetros do job | Os de antes da primeira errata que os mudou |
| 10 | Incluiu mês (219) sem linha que fique | O mês sai da versão aprovada, e as datas do job voltam (confirmado pelo Tiago em 21/12/2026) |
| 11 | Incluiu mês com linha vermelha (PP) | O mês fica |

Depois de desfeita:

- **A errata volta pronta para a Produção** (159), com o efeito líquido das desfeitas (sem as linhas que
  viraram vermelhas, sem ordem e sem item movido). Como toda pronta, segura o faturamento até ser enviada
  ou descartada. A faixa dela diz "Errata devolvida e desfeita pelo financeiro" e mostra o motivo.
- **O "Editar planilha" abre a errata do zero.** O botão não muda mais para "Revisar errata pronta"; a pronta
  abre pelo "Revisar e enviar" da faixa dela. A errata feita do zero, quando gravada, **substitui a pronta**
  (só há uma por job): `registrar_errata_substituindo_pronta` descarta a pronta e registra a nova na mesma
  transação. Abrir e descartar não tira a pronta.
- **A faixa no job** fica até a correção (uma errata nova). Ela ganha o "×" **Tirar do destaque**, nesta e na
  da 333: sai para todos, e quem tirou fica registrado. O motivo continua no card de Erratas.
- **O card de Erratas** mostra a devolução como "Devolvida e desfeita", e a errata desfeita com o selo
  "Desfeita" e o efeito riscado.
- A errata desfeita sai da revisão, das linhas marcadas na revisão, da foto da abertura, do histórico da
  planilha e da conta da revisão de save.

## A fronteira do faturamento (Tiago, 21/12/2026)

Não sai faturamento com errata ativa que mude custo, faturamento ou valor. O envio do GP (inclusive por mês e
em lote, 263) já trava com errata em revisão e com pronta (`conferirEnvioDoJob`). O **Novo faturamento** do
financeiro não travava: agora `emitirFaturamento` recusa os jobs da nota com revisão pendente ou pronta parada,
pela função `jobs_com_errata_ativa` (o financeiro não lê `jobs_erratas_prontas`). É o espelho da 337: depois do
faturamento, só remanejamento; antes, nenhum faturamento com errata dessas ativa. Como defesa, o desfazer
recusa tirar mês que já foi para faturamento.

## Como o sistema faz

O plano do que volta é uma função pura (`planoDoDesfazer`, com testes) que a action usa para a prévia, para a
conta dos espelhos (`lib/data/espelhos-do-job.ts`, a mesma de todo escritor) e para montar a pronta. A função do
banco `desfazer_errata_do_job` grava: ela mesma lê de `jobs_erratas_itens` o que volta em cada linha e recusa o
plano cujos conjuntos (linhas que saem, que viram vermelhas, que voltam) não batem com os dela ("Recarregue a
página"). Tudo numa transação, com auditoria `job.errata_desfeita`.

## Onde mora

| O quê | Arquivo |
|---|---|
| Colunas, funções e gatilho | `supabase/migrations/20261221880001_devolver_errata_desfazendo.sql` |
| A regra, com testes | `lib/calculos/desfazer-errata.ts` |
| A leitura, os espelhos e a pronta | `lib/data/desfazer-errata.ts` |
| Ações (prévia, desfazer, tirar do destaque) | `financeiro/abertura-de-job/devolucao-actions.ts` |
| A escolha no pop-up | `financeiro/abertura-de-job/escolha-da-devolucao.tsx` |
| A pendência da devolução desfeita | `devolucaoDesfeitaPendente` em `lib/calculos/devolucao-da-errata.ts` |
| O "×" | `jobs/[jobId]/tirar-do-destaque-button.tsx` |
| Errata do zero | `abrirErrata(doZero)` em `job-realizado-section.tsx`; `substituiPronta` em `registrarErrata` |
| Trava do Novo faturamento | `emitirFaturamento` em `financeiro/contas-a-receber/actions.ts` |

## Teste (21/12/2026, TES-1012/26, no Sandbox)

Pela tela, de ponta a ponta: o GP fez uma errata (Cenografia R$ 100.000,00 → R$ 110.000,00 e a linha nova
"Locação de gerador", R$ 5.000,00); o administrador devolveu com "Voltam ao que eram" (a prévia mostrou o
faturamento de R$ 160.059,65 para R$ 139.182,30, a Cenografia voltando e a linha nova saindo). No banco: a
Cenografia em R$ 100.000,00, a linha nova apagada, o job fora da revisão, a errata desfeita e a pronta criada.
Na página do job: a faixa "Errata devolvida e desfeita" com o ×; na planilha, "Editar planilha" abrindo vazio e
"Revisar e enviar" abrindo a pronta como estava; a errata feita do zero (R$ 105.000,00) descartou a pronta e
voltou o job à fila como "Reenvio"; o card mostrou a errata riscada. Por fim, uma 2ª devolução com os números
valendo, e o × tirou a faixa (registrado "Admin Sandbox").

Ficaram no Sandbox: no TES-1012/26, a Cenografia em R$ 105.000,00 e a errata esperando revisão; no TES-1023/26 e
no TES-1035/26, a errata reenviada, esperando revisão; no TES-1006/26, uma pronta esperando a Produção, duas
linhas vermelhas e as PPs PP-00966, 00967, 00969 (no Item 6 do Agrupamento 3, por engano do teste) e 00970.

**2ª rodada (21/12/2026), também pela tela, no Sandbox:**

- **TES-1006/26 — valores, linhas e organização.** O GP fez uma errata com Item 2 de R$ 10.000,00 para
  R$ 14.000,00, duas linhas novas (uma em agrupamento novo, "Grupo 338"), um item renomeado, um item movido de
  agrupamento e um agrupamento renomeado. Depois gerou PP-00966 (R$ 12.000,00) no Item 2 e PP-00967 (R$ 1.000,00)
  numa linha nova. A prévia avisou as duas PPs; desfeita, o banco ficou com o Item 2 em R$ 10.000,00 (R$ 2.000,00
  abaixo da PP), a linha nova com PP como linha vermelha, a sem PP apagada, o "Grupo 338" fora, os nomes de
  volta, o item de volta ao agrupamento de antes, e os números do job iguais aos de antes da errata.
- **TES-1023/26 — parâmetros.** Errata de honorários 12% → 15%; desfeita, voltou a 12% e o valor do job a
  R$ 6.959,12. A pronta guarda os 15%.
- **TES-1035/26 — mês incluído.** A errata da revisão tinha incluído dezembro (sem PP); desfeita, dezembro saiu da
  versão aprovada com o agrupamento dele, o fim do job voltou a 30/11 (errata antiga, sem as datas guardadas:
  vale o fim do último mês que ficou) e a pronta traz o mês de volta.
- **Trava do Novo faturamento:** `jobs_com_errata_ativa`, chamada como o administrador do Sandbox, devolveu
  TES-1012/26 (revisão), TES-1006/26 e TES-1023/26 (pronta) e deixou de fora TES-1001/26 (livre).

**3ª rodada (22/12/2026), na versão publicada, com os usuários do Sandbox:**

- **O GP enviou as três prontas que voltaram:** com organização (TES-1006/26: nomes, "Grupo 338" recriado, a
  linha vermelha intacta), com parâmetros (TES-1023/26: honorários em 15%) e com mês (TES-1035/26: dezembro de
  volta, fim do job em 31/12 e a data de antes, 30/11, guardada na errata).
- **O Novo faturamento recusou a nota** do TES-1012/26 (errata em revisão) e do TES-1006/26 (errata pronta
  parada), com o motivo na tela e sem criar nota.
- **Erro achado e corrigido (cee01172):** a faixa da pronta contava a linha nova que virou vermelha e anunciava
  R$ 172.203,31, quando o envio dava R$ 170.811,48. O envio sempre recalculou; só o número exibido estava errado.
  A pronta passou também a voltar com a descrição da errata. Conferido depois da publicação: faixa e envio no
  mesmo R$ 169.837,21.

Ficaram no Sandbox: no TES-1012/26, a Cenografia em R$ 105.000,00, duas erratas (a 1ª desfeita), duas
devoluções e a pronta descartada; no TES-1006/26, TES-1023/26 e TES-1035/26, a errata desfeita, a devolução e a
pronta esperando a Produção; no TES-1006/26, PP-00966 e PP-00967 geradas.

**2ª rodada (21/12/2026), também pela tela, no Sandbox:**

- **TES-1006/26 — valores, linhas e organização.** O GP fez uma errata com Item 2 de R$ 10.000,00 para
  R$ 14.000,00, duas linhas novas (uma em agrupamento novo, "Grupo 338"), um item renomeado, um item movido de
  agrupamento e um agrupamento renomeado. Depois gerou PP-00966 (R$ 12.000,00) no Item 2 e PP-00967 (R$ 1.000,00)
  numa linha nova. A prévia avisou as duas PPs; desfeita, o banco ficou com o Item 2 em R$ 10.000,00 (R$ 2.000,00
  abaixo da PP), a linha nova com PP como linha vermelha, a sem PP apagada, o "Grupo 338" fora, os nomes de
  volta, o item de volta ao agrupamento de antes, e os números do job iguais aos de antes da errata.
- **TES-1023/26 — parâmetros.** Errata de honorários 12% → 15%; desfeita, voltou a 12% e o valor do job a
  R$ 6.959,12. A pronta guarda os 15%.
- **TES-1035/26 — mês incluído.** A errata da revisão tinha incluído dezembro (sem PP); desfeita, dezembro saiu da
  versão aprovada com o agrupamento dele, o fim do job voltou a 30/11 (errata antiga, sem as datas guardadas:
  vale o fim do último mês que ficou) e a pronta traz o mês de volta.
- **Trava do Novo faturamento:** `jobs_com_errata_ativa`, chamada como o administrador do Sandbox, devolveu
  TES-1012/26 (revisão), TES-1006/26 e TES-1023/26 (pronta) e deixou de fora TES-1001/26 (livre).

**Não exercitado na tela:** o formulário do Novo faturamento recusando a nota (a página não abriu no servidor
local: a máquina estava sem memória) e o envio, pelo GP, das prontas com organização, parâmetros e mês. O
conteúdo delas foi conferido contra o formato que o próprio editor grava.

## Fora desta decisão

- O ícone de "faturado parcialmente" na caixa de erratas da Abertura de Job (pedido do Tiago para depois da 337).
- BV "a negociar" cancelado pela errata não volta (a errata não guarda quais foram).
