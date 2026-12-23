# 307 — A diferença do pagamento mora na baixa: desconto do fornecedor, arredondamento e motivo da parcial

**Data:** 2026-12-13
**Status:** aceita e implementada em 13/12/2026, conferida no Sandbox.
**Quem decidiu:** Tiago, no protótipo "Valor pago diferente da PP"
(https://claude.ai/artifact/HR8ZjEdhcperUcXziYkSEC, versões 1 a 5; a v5, com o
arredondamento, aprovada em 13/12: "Aprovado, implemente"). As escolhas de antes:
diferença classificada pelo tipo (30/11), Realizado pela regra B (05/12), a
produção só vê o pago (05/12), arredondamento até R$ 2,00 num clique (protótipo
do ajuste de centavos, 12/12).
**Relaciona-se com:** [290](290-pagamento-a-maior-busca-e-saldos-na-conciliacao.md)
(o pagamento a maior, que continua como está), [196](196-popup-de-baixa-pix-caixas-e-juros-no-boleto.md)
(juros e multa), [200](200-acoes-da-conciliacao-automatica.md) (a baixa aberta pela linha do banco que pagou menos),
[262](262-conciliacao-acertar-e-conciliar.md) (o "Fechar a diferença").

## O problema

Pagar diferente do título só tinha dois caminhos:

- **a mais:** juros e multa (boleto, 11 · Despesa com Juros) ou o pagamento a maior
  por erro (decisão 290: o excesso fica a recuperar do fornecedor);
- **a menos:** a baixa parcial, que deixa o resto a pagar para sempre.

O desconto do fornecedor e o arredondamento de centavos não tinham caminho. A PP era
editada para o valor pago (PP-01100 e PP-01130, em 16/11, e a produção questionou) ou
a linha do banco não conciliava (centavos a menos em PIX da Santander, 07 e 08/12).

## A revisão do motor do pagamento a maior (13/12)

O Tiago pediu, antes do pagamento a menor, a revisão do motor da 290. Conclusão: ele
funciona e fica como está. O "a menor" **não** usa o mesmo destino, porque não é a
mesma coisa:

| O banco pagou… | O que é | Onde fica |
|---|---|---|
| a mais, por atraso | juros | 11 · Despesa com Juros (196) |
| a mais, por erro | dinheiro que volta | 02 · Pagamento a maior + a recuperar (290) |
| a mais ou a menos, até R$ 2,00 | arredondamento | **no custo do próprio título (307)** |
| a menos, desconto do fornecedor | custo menor, nada a cobrar | **no custo do próprio título (307)** |
| a menos, ficou devendo | o resto a pagar | baixa parcial, **agora com motivo (307)** |

O que unifica é o **registro**: toda diferença fica na própria baixa, com o tipo e o
motivo, e a PP mostra o pago. Achado da revisão: o AV-00476 (devolução da 290) ficou
com R$ 0,02 a recuperar; o "Encerrar" da 290 resolve.

## A decisão

### A diferença na baixa

Três colunas em `lancamentos_financeiros`, só nas baixas de saída de PP e de avulsa
(recorrência inclusive):

- `ajuste_valor`: o que a baixa quita além do dinheiro, **com o sinal**. Positivo: o
  título foi quitado com menos (desconto, ou arredondamento a menos). Negativo: o banco
  pagou até R$ 2,00 a mais (arredondamento a mais), e o lançamento leva o valor do banco.
- `diferenca_tipo`: `desconto` | `arredondamento` (com ajuste) ou `combinado` | `erro` |
  `outro` (o motivo da baixa parcial, sem ajuste).
- `diferenca_motivo`: obrigatório no desconto, no erro e no outro; automático no
  arredondamento ("Arredondamento de R$ 0,31 a menos na conciliação.").

A PP (e a avulsa) **nunca muda de valor**. `_bruto_baixado` soma o ajuste: o título
com desconto ou arredondamento a menos fica quitado.

### Desconto do fornecedor

Na baixa (Títulos a Pagar, ou "Completar" pela linha do banco), a caixa **"Desconto do
fornecedor"** ao lado da "Baixa parcial": o campo vira "Valor pago", a diferença
aparece como desconto ("o título fica quitado com R$ X; o valor da PP não muda") e o
motivo é obrigatório. Na Conciliação automática, o "Fechar a diferença" ganha
"Desconto do fornecedor"; o "Completar" abre a baixa com o desconto ligado. Não vale
no cartão, na folha, na PP de verba nem na parcela que foi para remessa (as mesmas
travas da baixa parcial). Não vai junto com juros.

### Arredondamento (até R$ 2,00)

Na Conciliação automática, quando a linha de saída e o título (PP, avulso ou
recorrência, um só) diferem em até **R$ 2,00, para mais ou para menos**, a linha já
chega com **"✓ Arredondamento"** escolhido e aberta: um clique em **Conciliar**. A baixa
sai pelos dados do banco, o ajuste fica na baixa, sem juros, sem valor a recuperar e
sem motivo para escrever. Acima de R$ 2,00, o "Fechar a diferença" oferece o de sempre
(a menos: desconto ou parcial; a mais: juros ou pago a mais). O limite mora em
`LIMITE_DO_ARREDONDAMENTO` (`lib/financeiro/diferenca-na-baixa.ts`) e em
`_limite_do_arredondamento()` no banco: para baixar, muda-se nos dois.

### Motivo da baixa parcial

A baixa parcial de PP ou avulso a pagar pede o motivo: **Pago em partes, combinado**
(texto opcional), **Pago a menos por erro** ou **Outro** (texto obrigatório). Pela
linha do banco, a parcial de um título só passa a ir pelo "Completar" (abre a baixa
para dizer o motivo).

### O Realizado do job (regra B)

O Realizado do item é a soma das PPs **menos o ajuste das baixas delas**: o desconto
sai, o arredondamento a menos sai e o a mais entra (o item fica no valor pago). ~~Os
juros continuam fora (11).~~ **Revisão de 14/12/2026 (Tiago):** os juros e a multa da
baixa entram no Realizado do item da PP, porque desde a [309](309-juros-da-baixa-no-centro-do-titulo.md)
são custo do job (o centro do título); o item fica no que saiu do banco. O que falta
pagar continua dentro. `recalcular_realizado_do_item`
e `realizado_em_pps_das_linhas_do_job` leem o ajuste; um gatilho em
`lancamentos_financeiros` recalcula o item quando o ajuste nasce, muda ou sai
(cancelamento, estorno, Desfazer). A `vw_job_rentabilidade` lê o `total_realizado` e
acompanha sozinha. Com uma PP só no item, o unitário acompanha o total.

### Onde o pago aparece

`pago_das_pps(ids)` devolve, por PP, o principal, os juros, o desconto, o
arredondamento e o número de baixas; o motivo só para admin e financeiro.

- **Tela da PP** (coluna Dados, a mesma do financeiro e do "Visualizar" do job): o bloco
  **"Pago"** embaixo de "Valor da PP" quando a baixa foi diferente.
- **Aba de PPs do job:** uma linha **embaixo do valor** ("− R$ 400,00 desconto",
  "pago R$ 1.540,13"), com a conta na dica. Escolha pelo ★ do protótipo (o Tiago não
  escolheu entre "embaixo" e "coluna própria"; a coluna pode vir depois).
- **Painel de PPs do item:** "No Realizado do item" no topo e a conta no cartão da PP.
- **Sublinha da PP na Planilha Interna:** o valor no Realizado e a marca da diferença.

A **produção** (telas de `/jobs/…`) vê o pago, o desconto e, desde 14/12/2026, os juros
e a multa (que entram no Realizado; "Sim, vê os juros", Tiago): sem motivo, sem "falta
pagar", sem arredondamento. O financeiro (tela da PP no Contas a Pagar e a
planilha na abertura do job) vê a conta inteira e o motivo. O desconto continua
visível para a produção porque muda o Realizado (pergunta do protótipo que ficou sem
resposta; seguiu o que a v3 já mostrava).

## Banco

- `20261213900001_diferenca_na_baixa_desconto_e_arredondamento.sql` — as colunas e as
  travas (`chk_lanc_*`), `_bruto_baixado` com o ajuste, `_registrar_diferenca_na_baixa`,
  `baixar_titulo_com_diferenca` (a baixa da tela e a diferença numa transação só),
  `arredondar_baixa_e_conciliar`, o Realizado com o ajuste, o gatilho e `pago_das_pps`.
  Auditoria: `financeiro.diferenca_na_baixa`.
- `20261213900002_arredondamento_a_menos_usa_o_que_falta.sql` — correção achada no
  teste: no arredondamento a menos a baixa já sai pelo valor do banco, e o ajuste é o
  que falta do título.
- `20261213900003_acerto_da_linha_aceita_os_ajustes_novos.sql` — o acerto guardado da
  linha (`conciliacao_acertos.ajuste`) passa a aceitar `amais`, `abater`, `desconto` e
  `arredondamento`. Os dois primeiros eram recusados desde a 290 ("Entrada inválida."
  ao escolher "Pago a mais" na linha).

## Conferido (Sandbox, Conta Teste 253, 13/12/2026)

Extrato de teste `teste-diferenca-307.ofx` (4 linhas de 12/12) importado pela tela e
retirado no fim; a baixa parcial de teste cancelada pela tela. O Sandbox voltou ao
estado de antes (nenhum lançamento com diferença).

- **Arredondamento a menos:** PP-00576 de R$ 800,00, banco R$ 799,69 → linha chega com
  "✓ Arredondamento", um clique: PP paga, baixa de R$ 799,69 com ajuste R$ 0,31,
  Realizado do item R$ 799,69.
- **Arredondamento a mais:** PP-00956 de R$ 1.800,00, banco R$ 1.800,80 → a lista mostra
  Arredondamento (escolhido), Juros e multa e Pago a mais; um clique: baixa de
  R$ 1.800,80 com ajuste −R$ 0,80, sem juros nem valor a recuperar, Realizado R$ 1.800,80.
- **Desconto:** PP-00079 de R$ 4.000,00, banco R$ 3.000,00 → acima de R$ 2,00 a lista
  oferece parcial e desconto; "Completar" abre a baixa com o desconto ligado; sem
  motivo, "Escreva o motivo do desconto."; com motivo, PP paga, desconto R$ 1.000,00,
  Realizado do item de R$ 9.000,00 para R$ 8.000,00.
- **Telas:** aba de PPs ("R$ 4.000,00 / − R$ 1.000,00 desconto"), bloco "Pago" na PP pelo
  olho (sem motivo), painel do item ("R$ 9.000,00 em PPs − R$ 1.000,00 de desconto do
  fornecedor = R$ 8.000,00" e o cartão), sublinha da planilha, e a tela da PP no
  financeiro com o motivo.
- **Parcial com motivo:** pela tela de Títulos a Pagar, aluguel de teste (recorrência)
  de R$ 1.650,00 pago com R$ 1.000,00: sem motivo, "Diga por que a baixa é parcial.";
  com "Pago a menos por erro" e o texto, a baixa grava o motivo e R$ 650,00 ficam a pagar.
- **Desfazer:** retirar o extrato desfez as três conciliações; as PPs voltaram a
  aprovadas e o Realizado aos valores de antes (R$ 9.000,00, R$ 800,00, R$ 1.800,00).

**Não exercitado:** desconto pelo Títulos a Pagar sem linha do banco (o mesmo caminho do
"Completar"); arredondamento de avulso pela linha; a PP com mais de uma parcela.

## Correções de 14/12

Desconto pelo Títulos a Pagar, sem linha do banco (PP-00079 do Sandbox, R$ 4.000,00 paga
com R$ 3.000,00): o banco gravou certo, mas duas telas contavam só o que saiu da conta.

- O aviso depois da baixa dizia "Faltam R$ 1.000,00". Agora diz "Desconto de R$ 1.000,00:
  título quitado."
- O pop-up "Baixa registrada" mostrava "Parcial · falta R$ 1.000,00" e o botão "Baixar o
  restante". As baixas do documento passam a trazer `ajuste_valor` e `diferenca_tipo`
  (`lib/data/baixas-do-documento.ts`): o quitado soma a diferença, como `_bruto_baixado`,
  e o pop-up mostra a linha "Desconto do fornecedor" ou "Arredondamento".

Conferida também a sublinha da planilha do job: unitário R$ 3.000,00 e total R$ 3.000,00.

## Entrega 2: o arredondamento no recebimento (14/12)

O Tiago aprovou a v6 do protótipo: o mesmo arredondamento, até R$ 2,00 para mais ou para
menos, na linha de ENTRADA do banco, para a NF a receber e o recebimento avulso
(rendimento e valor a recuperar ficam fora). Só o arredondamento: desconto e motivo da
parcial continuam só no pagamento. A NF pede o subtipo da receita na linha antes do
"Conciliar", como já pedia.

**Receita do job = valor recebido** (escolha do Tiago). `vw_job_rentabilidade.faturamento_realizado`
desconta o arredondamento das NFs do job (`_arredondamento_recebido_do_job`, rateado pelo
valor de cada item da NF; a parte de um item de BV fica fora). O imposto realizado
continua calculado sobre a NF, e `faturamento_realizado_bruto` (o do Relatório de
Faturamento) não muda.

Banco: migration `20261214900001_arredondamento_no_recebimento.sql`
(`_falta_do_documento_da_baixa` e `_quitar_documento_da_baixa` com o título a receber,
inclusive o BV recebido; `_registrar_diferenca_na_baixa` aceita a entrada só com o
arredondamento e audita como `titulo_receber`; `arredondar_baixa_e_conciliar` aceita a linha
de entrada; a view refeita a partir da definição atual). A tela: `ajustesPossiveis` e
`arredondarEConciliar` liberam a entrada; o pop-up "Baixa registrada" diz "recebido a menos
(ou a mais) que o título".

Conferido no Sandbox (Conta Teste 253, extrato `teste-arred-recebimento.ofx` de 14/12):
NF TESTE-275A (R$ 1.500,00) recebida com R$ 1.499,70 e NF 257 (R$ 1.000,00) com
R$ 1.000,40, as duas pela linha, com "✓ Arredondamento" já escolhido. Títulos pagos,
ajuste 0,30 e −0,40, auditoria gravada. Rentabilidade › Realizado: TES-1012/26 R$ 2.999,70
(bruto R$ 3.000,00) e TES-1026/26 R$ 1.000,40, imposto sobre a NF. O extrato foi retirado e
as duas NFs voltaram a em aberto.

## Entrega 3: a sugestão pelo arredondamento e o "Conciliar" no lugar do "Completar" (14/12)

Aprovada pelo Tiago nas versões v7b e v8b do protótipo.

**A sugestão pelo arredondamento.** O motor (`lib/conciliacao/motor.ts`) ganhou o passo 5b,
o último antes de desistir: a linha que nenhum passo casou procura, no mesmo dia e no mesmo
sentido, o título a até R$ 2,00 dela (PP, avulso ou recorrência na saída; NF ou recebimento
avulso na entrada), o de valor mais perto, e o CNPJ do histórico tem de bater quando existe.
Confiança média. A linha já chega preenchida, com o título e o "✓ Arredondamento", e
mostra "Conciliar"; não entra no "Conciliar tudo o que foi acertado" sem a pessoa olhar.

**O "Conciliar" no lugar do "Completar".** O "Completar" fica só para a retenção na fonte.
- Pago a mais, desconto do fornecedor e baixa parcial: escolhido o ajuste no "Fechar a
  diferença", o motivo se escreve embaixo da linha (no pago a mais, também a data em que o
  valor volta, opcional; na parcial, "Combinado em partes" dispensa o texto). Sem o motivo,
  o "Conciliar" avisa e marca o campo. Desconto e parcial gravam pela
  `diferenca_e_conciliar`; o pago a mais, pela `registrar_pago_a_mais_pela_linha` (290).
- Juros e multa: num clique em qualquer forma de pagamento, pela `juros_e_conciliar`
  (`_lancar_juros_da_baixa`, no centro do título, decisão 309). Antes, a tela só deixava o
  boleto ir num clique, e esse caminho chamava a baixa em lote, que não lança juros: a soma
  não batia com a linha.
- A NF a receber chega com o centro de custo: a avulsa, com o da própria nota; a de job, a de
  save e a de BV não gravam centro na nota (decisão do Tiago de 17/08/2026, comentário da
  migration `20260817000005`), e a conciliação usa o padrão pela origem
  (`centroPadraoDaNota` em `lib/data/planilha-de-titulos.ts`): job `01 · Receita · Geral
  (provisório)`, só save `01 · Receita · Save`, BV `02 · Custo Operacional · Geral
  (provisório)`, porque o BV é redutor do custo e não receita (Tiago, 14/12). Na produção, as
  63 baixas de NF de job usaram `01 · Receita · Geral (provisório)`. A pessoa troca na linha;
  o subtipo vazio fica marcado com o ícone, e o "Conciliar" avisa para escolher.
- A receita por serviço do job (Ativação, Fee, Always On…) e o save que vira job quando é
  consumido já estão no plano de contas novo (decisão 304): ficam para a ligação dele.

Banco: migration `20261214900002_juros_e_diferenca_pela_linha.sql`.

Conferido no Sandbox (Conta Teste 253, extrato `teste-307-entrega3.ofx`, 5 linhas): o
aluguel AV-00009 (R$ 1.650,00 × R$ 1.649,40) chegou sugerido e preenchido e conciliou num
clique; a PP-00956 (R$ 1.800,00 × R$ 1.830,00 num PIX) com "Juros e multa" conciliou num
clique, com R$ 30,00 de juros no centro do título; a NF TESTE-275A (job, R$ 1.500,00) chegou
com "REC · Geral (provisório)" e conciliou; a PP-00079 (R$ 4.000,00 × R$ 3.600,00) com o
desconto: sem o motivo, o aviso; com o motivo e sem o centro da PP, o aviso do subtipo; com
os dois, conciliou com R$ 400,00 de desconto; a PP-00576 (R$ 800,00 × R$ 1.000,00) com o
pago a mais e o motivo na linha conciliou, com R$ 200,00 a recuperar. O extrato foi retirado
e tudo voltou ao estado de antes.

## Entrega 4: o arredondamento com dois ou mais títulos na linha (23/12)

Pedido do Tiago em 22/12/2026, sem protótipo: "que o processo funcione exatamente igual a
como acontece com a aproximação normal". O caso: a linha do banco de 09/12, de −R$ 6.117,93,
paga dois títulos de R$ 3.058,97 (soma R$ 6.117,94): R$ 0,01 de diferença. Outro igual: dois
avulsos de R$ 8.625,28 (R$ 17.250,56) contra o débito de R$ 17.250,50. O arredondamento só
aceitava um título, e a linha não fechava.

**A regra, a mesma do título único:**

- o limite de R$ 2,00 é do **total da linha** (banco − soma dos títulos), não de cada título;
- vale no pagamento (PP, avulso, recorrência) e no recebimento (NF, recebimento avulso), para
  mais e para menos, com os títulos da **mesma origem** (a trava "uma origem por lote" da baixa
  em lote continua valendo, e a tela só oferece o ajuste quando a origem é uma só);
- a diferença inteira entra em **um** título: o de **maior valor em aberto** e, no empate, o
  **último** da linha. Os outros baixam pelo valor cheio. A soma das baixas fecha com a linha
  no centavo (`conciliar_linha` confere);
- a linha chega com "✓ Arredondamento" escolhido quando a diferença cabe, e sai num clique em
  "Conciliar". O "Desfazer" é o de sempre: cancela todas as baixas da linha.

**Código.** `repartirArredondamento` (`lib/financeiro/diferenca-na-baixa.ts`, com teste) decide
o título e o valor de cada baixa. `arredondarEConciliar` aceita `itens` com um ou mais títulos:
a menos, o título escolhido baixa com a diferença já tirada; a mais, todos baixam cheios e o
banco soma a diferença na baixa do escolhido. `ajustesPossiveis` e a ação da linha
(`dia-a-dia-tabela.tsx`) deixam de exigir um título só; os textos ganharam o plural ("a soma dos
N títulos", "na baixa do título de maior valor").

**Banco.** Migration `20261223100001_arredondamento_em_varios_titulos.sql`: a função nova
`arredondar_baixas_e_conciliar(p_linha_id, p_lancamento_ids uuid[], p_ajuste_lancamento_id)`.
Confere que todas as baixas são da conta, livres, no sentido da linha e de título que aceita o
ajuste; grava o arredondamento numa só, pela `_registrar_diferenca_na_baixa` de sempre (as
mesmas travas e a mesma auditoria `financeiro.diferenca_na_baixa`), e liga a linha a todas. A
`arredondar_baixa_e_conciliar` (um título) continua no banco, sem uso pelo código novo.

**Conferido no Sandbox** (Conta Teste 253, extrato `teste-arred-varios-titulos.ofx`, 5 linhas de
11/11, pela tela):

| Linha do banco | Títulos | Resultado |
|---|---|---|
| −R$ 49,97 | AV-00036 (R$ 20,00) + AV-00037 (R$ 30,00) | baixas de R$ 20,00 e R$ 29,97; ajuste 0,03 na AV-00037 |
| −R$ 2.600,45 | PP-00576 (R$ 800,00) + PP-00956 (R$ 1.800,00) | baixas de R$ 800,00 e R$ 1.800,45; ajuste −0,45 na PP-00956 |
| −R$ 3.299,94 | AV-00009 + AV-00023 (R$ 1.650,00 cada, recorrência) | empate: ajuste 0,06 no último (AV-00023, baixa de R$ 1.649,94) |
| +R$ 1.500,30 | duas NFs a receber (R$ 500,00 + R$ 1.000,00) | baixas de R$ 500,00 e R$ 1.000,30; ajuste −0,30 na de R$ 1.000,00 |
| −R$ 312,40 | AV-00010 (R$ 312,47), um título | igual ao de antes: baixa de R$ 312,40, ajuste 0,07 |

Em todas, a soma dos lançamentos é o valor da linha e só uma baixa leva `ajuste_valor`. O
"Desfazer" da linha das duas PPs cancelou as 2 baixas e as PPs voltaram a aprovadas; a retirada
do extrato desfez as outras quatro. O Sandbox voltou ao estado de antes.

**Limites.** A linha que mistura baixa já lançada com título em aberto não leva arredondamento
(como antes). Na verba e na folha nada mudou. O "Juntos fecham a conta" continua sugerindo só a
combinação que fecha exata: a com centavos de diferença a pessoa monta na linha.

## Em aberto

- A baixa pelo histórico (decisão 261) não aceita desconto nem arredondamento. Com a 270, a
  baixa comum já aceita data antes do início da conta e tem o desconto: o Tiago (14/12)
  não vê necessidade.
- A PP-01100 e a PP-01130 ficam com as sessões do acerto da conciliação (Tiago, 14/12).
- As PPs da SEFRA (PP-00226, banco R$ 0,80 a mais; PP-00236, R$ 0,01 a menos) esperavam
  este ajuste: agora fecham pelo arredondamento na linha do banco.
- A ligação do plano de contas novo (decisão 304) com a receita por serviço do job e o save
  que vira job.
