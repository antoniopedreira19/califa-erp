# 290 — Pagamento a maior, busca do lançamento e saldo do banco × conciliado na conciliação

**Data:** 2026-11-30
**Status:** aceita e implementada em 30/11/2026, em duas partes, conferidas no Sandbox.
Revista em 01/12/2026: o pagamento a maior aceita vários títulos e baixas já feitas.
Revista em 02/12/2026: o pagamento em dobro num PIX à parte.
O subtipo "02 · Pagamento a maior" fica **inativo** até o código estar no ar (ver
"Ordem do deploy").
**Quem decidiu:** Tiago, no protótipo "Diferenças, busca e saldos na conciliação"
(https://claude.ai/artifact/R4o77QKgYoLmzHbBjsLG1s, versões 1 a 6, "Aprovado, pode
implementar"), com as escolhas abaixo.
**Revê:** [262](262-conciliacao-acertar-e-conciliar.md) (os ajustes da diferença em pílulas)
e o "Adicionar lançamento" da [254](254-conciliacao-dia-a-dia.md).
**Relaciona-se com:** [251](251-subtipo-unico-completa-o-centro-de-custo.md) (o subtipo único
do 02), [286](286-avulso-pela-linha-do-banco-e-retencao-no-lancamento.md) (avulso
não tem job).

## Os problemas

1. **O pagamento errado virava juros.** Quando o banco pagou mais que o título por
   erro (valor digitado errado, pagamento em dobro), a única saída na linha era
   "Juros e multa": a diferença ia para 11 · Despesa com Juros, e o sistema não
   guardava que o fornecedor tinha de devolver. Não havia como registrar a
   devolução, nem parcial.
2. **Achar o lançamento era rolar a lista.** O "Adicionar lançamento" buscava só
   pela descrição, pelo fornecedor e pelo valor escrito com R$, em ± 7 ou ± 30
   dias, e mostrava no máximo 40. O "Associar" de Só no sistema não tinha busca.
3. **O saldo do banco não estava à vista.** Nenhuma tela da conta mostrava, num
   lugar só, o saldo do banco no último extrato e o quanto dele está conciliado.

## A decisão

### Parte 1 — busca, botão do ajuste e saldos (só tela e leitura)

- **Busca em todas as colunas** no "Adicionar lançamento": código, fornecedor, job,
  tipo, subtipo, TRI, Reg, data e o valor de qualquer jeito ("4800", "4.800",
  "4800,00"). Cada palavra precisa aparecer em alguma coluna. "Qualquer data" ao
  lado de ± 7 e ± 30 dias; chips **Todos · Em aberto · Baixados · Planilha Fin**
  (e **A recuperar**, parte 2) com a contagem; "+ N lançamentos com essa busca fora
  de ± 7 dias: ver em qualquer data"; até 300 lançamentos. O "Associar" ganhou
  busca pela descrição do banco e pelo valor.
- **Um botão para os ajustes:** "Fechar a diferença de R$ X" abre a lista dos
  ajustes que cabem na linha, uma linha curta cada (pedido do Tiago: "muito
  texto"). As pílulas da 262 saem.
- **Faixa "Saldo no banco · Saldo conciliado · Diferença"** entre a conta e as
  abas, igual no Extrato, nos Títulos e na Conciliação automática. A coluna
  **"Saldo no banco"** na lista das contas, com o dia e a diferença ("✓ bate"); o
  "Saldo atual" virou "Saldo no sistema". O "Saldo no sistema hoje" do protótipo
  saiu (pedido do Tiago: repetia o Extrato).
  - **Saldo conciliado** (regra do Tiago): o saldo inicial da conta e só o que está
    ligado a uma linha do extrato (baixas e linhas da planilha, cauda e previsões),
    até o último dia completo dos extratos. A diferença se explica no "i": linhas
    do banco pendentes, ignoradas e o resto (saldo inicial, baixa com valor
    diferente). As baixas sem linha no banco ficam fora e aparecem à parte.
  - **Saldo do banco:** o do último OFX que informa saldo (LEDGERBAL), mais ou menos
    as linhas até o dia — a conta do `_condicoes_do_fechamento`. **O R$ 0,00 dos
    OFX diários do Santander é real**: a California Santander tem resgate e
    aplicação automáticos (Contamax) e as linhas de cada dia somam zero (17 a
    25/11: 505 linhas, soma R$ 0,00). Por isso o zero não é tratado como "não
    informado".
  - Nesta etapa os dois saldos só ficam visíveis; eles ainda não batem, e está
    tudo bem (Tiago). Fazer bater é outra etapa.

### Parte 2 — o pagamento a maior por erro (com migration)

- **"Pago a mais"** ao lado de "Juros e multa", quando o banco pagou mais que um
  título só. O "Completar" abre o pop-up: o que aconteceu (Valor digitado errado,
  Pagamento em dobro, Pago a mais que a NF, Outro + detalhe) e a previsão da
  devolução. O título é baixado pelo valor dele; o excesso:
  - entra como **custo operacional na DRE, no subtipo novo "02 · Pagamento a
    maior", sempre sem job** (escolha do Tiago, no lugar do "fora da DRE" do
    protótipo) — uma conta avulsa de saída baixada na mesma linha;
  - fica **a recuperar do fornecedor** — um recebimento avulso em aberto, no mesmo
    subtipo. Quando o dinheiro volta, a devolução reduz o custo no mês em que volta.
- **Devolução:** a linha de entrada do banco, pelo "Adicionar lançamento" (o valor a
  recuperar tem o selo "a recuperar" e o chip "A recuperar"). Parcial: "Devolução
  parcial" no "Fechar a diferença"; o resto continua a recuperar ("R$ 300,00 de R$
  500,00").
- **Abatimento:** o fornecedor desconta do pagamento seguinte. Na linha que pagou
  menos que o título de um fornecedor com valor a recuperar, "Abater do valor a
  recuperar": o título sai pelo valor cheio e o valor a recuperar é baixado pela
  diferença, na mesma linha, sem dinheiro novo entrando. Um clique; entra no
  "Conciliar tudo". O fornecedor é achado pelo CNPJ/CPF (sem documento, pelo nome
  ou pela razão social).
- **Encerrar** o valor a recuperar (⋯ em Só no sistema): o que não vai voltar. Só
  fecha o saldo, com motivo, **sem despesa nova** — o custo já está na DRE desde o
  pagamento (escolha do Tiago). Nada voltou: o recebimento a recuperar sai. Voltou
  uma parte: ele fica quitado pelo que voltou.
- **"Os juros eram pago a mais"** (⋯ da linha conciliada com juros e multa): o
  lançamento dos juros vira a baixa da saída "02 · Pagamento a maior", sem job, e
  nasce o valor a recuperar. A conciliação da linha não muda. É o caso que motivou
  o pedido.
- **Desfazer** a linha com pagamento a maior: a saída e o valor a recuperar saem,
  os juros reclassificados voltam a ser juros, e as baixas do título são canceladas
  como sempre. É recusado quando o valor a recuperar já teve devolução ou
  abatimento ("desfaça aquela linha antes").

### O subtipo e a regra do subtipo único (decisão 251)

O 02 tinha um subtipo só, "Geral (provisório)", e o sistema completava sozinho o
centro de custo de toda PP com ele. Um segundo subtipo ativo no 02 desligaria a
regra: todas as PPs voltariam a sair "sem centro de custo" na conciliação. Escolha
do Tiago: o "Pagamento a maior" fica **fora da regra** e **aparece nas listas**
como qualquer subtipo. A marca é a coluna `plano_contas_subtipos.uso_especifico`
(`'pagamento_a_maior'`), lida por `subtipoUnicoPorTipo` e pela troca de tipo na
linha da conciliação.

## Banco

- `20261130995001_saldos_banco_e_conciliado.sql` — `saldos_banco_e_conciliado(tenant,
  conta?)`: por conta, o saldo do banco, o conciliado e o que explica a diferença.
  SECURITY DEFINER, admin/financeiro (`_exige_financeiro_conciliacao`), só leitura;
  ~70 ms para as contas do tenant.
- `20261130995002_pagamento_a_maior_pela_conciliacao.sql` — `uso_especifico` e o
  subtipo "998 · Pagamento a maior" no 02 dos dois tenants; a tabela
  `pagamentos_a_maior` (RLS: leitura para admin/financeiro do tenant; só as funções
  escrevem); `registrar_pago_a_mais_pela_linha`, `abater_pago_a_mais_pela_linha`,
  `reclassificar_juros_como_pago_a_mais`, `encerrar_valor_a_recuperar`; o
  `desfazer_conciliacao` passa a tirar o pagamento a maior da linha. Auditoria:
  `conciliacao.pagamento_a_maior_registrado`, `…_abatido`,
  `conciliacao.juros_reclassificados`, `conciliacao.valor_a_recuperar_encerrado`.
- `20261130995003_…_subtipo_inativo_ate_o_deploy.sql` — o subtipo nasce inativo.
- `20261130995004_desfazer_pagamento_a_maior_encerrado.sql` — o Desfazer da linha
  encerrada sem nada ter voltado desfaz igual.
- `20261130995005_desfazer_lista_antes_do_pagamento_a_maior.sql` — correção achada
  no teste: apagar a saída do excesso aciona `trg_lancamento_desliga_a_linha`, que
  soltava a linha antes de o Desfazer listar a baixa do título; a baixa ficava sem
  cancelar. Agora a lista vem primeiro.

## Ordem do deploy

1. Push do código (o `subtipoUnicoPorTipo` que ignora o `uso_especifico`).
2. Depois do deploy na Vercel, aplicar
   `20261130995006_pagamento_a_maior_subtipo_ativo.sql` (ativa o subtipo nos dois
   tenants). Antes disso, o "Pago a mais" e a reclassificação recusam com "O plano
   de contas não tem o subtipo "02 · Pagamento a maior" ativo."

## Conferido (Sandbox, Conta Teste 253, 30/11/2026)

Extrato de teste importado pela tela (`teste-pago-a-mais-290.ofx`, 4 linhas) e
retirado no fim; o Sandbox voltou ao estado de antes.

- Faixa e lista das contas: banco R$ 54.065,00, conciliado R$ 52.000,00, diferença
  R$ 2.065,00 = as 3 linhas pendentes; com o extrato de teste, o banco foi a R$
  48.415,00 em 17/11.
- Busca: "12345,67" acha o título de R$ 12.345,67; "Qualquer data" abre os 25 de
  "teste"; o aviso "+24 fora de ± 7 dias"; o "Associar" filtra.
- Pago a mais: PP-00572 de R$ 3.000,00 paga com R$ 3.500,00 → PP baixada, saída
  AV-00014 (02 · 998, sem job, baixada), a recuperar AV-00015 (R$ 500,00), linha
  conciliada como baixa.
- Devolução parcial de R$ 200,00 (AV-00015 com R$ 300,00 a recuperar); abatimento de
  R$ 300,00 na PP-00956 de R$ 1.800,00 paga com R$ 1.500,00 (AV-00015 quitado, PP
  paga); Desfazer do abatimento (tudo volta); Desfazer da linha do pago a mais
  recusado ("AV-00015 já teve devolução ou abatimento").
- Juros: PP-00576 de R$ 800,00 paga com R$ 850,00 por boleto com R$ 50,00 de juros →
  "Os juros eram pago a mais" → AV-00017 a recuperar → Encerrar → Desfazer da linha
  (os juros voltaram e a baixa foi cancelada).
- Depois da correção 995005: pago a mais e Desfazer de novo → PP-00572 volta a
  aberta, nada sobra.

**Não exercitado:** pago a mais de avulso ou recorrência (o caminho é o mesmo da PP);
mais de um valor a recuperar do mesmo fornecedor num abatimento só.

### ⚠️ Pagamento a maior com vários títulos (2026-12-01)

Um PIX pode pagar vários títulos de uma vez, alguns já baixados sem linha, e
ainda passar do total. A ação `registrarPagoAMaisPelaLinha` aceita agora
`lancamentoIds` (as baixas já feitas, como no misto) além dos `itens` (títulos a
baixar na hora). O excesso é a linha menos a soma de todos. A função do banco
`registrar_pago_a_mais_pela_linha` já recebia uma lista e não mudou. O título de
referência é o do primeiro lançamento da lista. O diálogo "Pago a mais" da tela
continua com um título só.

Pedido do Tiago em 01/12 ("Ajustar a 290"), para fechar um reembolso de 18/11 que
pagou cinco PPs já baixadas e repetiu uma sexta (DIV-072). Conferido no Sandbox:
linha de −300,00 com o AV-00014 (123,45) baixado antes, 176,55 a recuperar
(AV-00018); chamada sem título recusada com "Escolha o título que esta linha do
banco pagou."

### ⚠️ Pagamento em dobro num PIX à parte (2026-12-02)

O pagamento a maior só cabia quando o mesmo PIX levava o título e o excesso. O
título pago duas vezes em **dois** PIX não tinha caminho: o segundo PIX, sem
título próprio, era recusado ("Escolha o título que esta linha do banco pagou"),
e o dobro ficava como despesa, sem o valor a recuperar.

Agora o ⋯ da linha de saída tem **"Pagamento em dobro"**. O pop-up lista os
títulos já pagos (baixa de PP ou de conta avulsa) com o mesmo valor da linha,
conciliados com outra linha do banco, a até 60 dias. Escolhido o título, a linha
inteira vira a saída "02 · Pagamento a maior" (sem job) e o mesmo valor fica a
recuperar do fornecedor, com a previsão da devolução, como no resto da 290. A
baixa do título não muda; o registro em `pagamentos_a_maior` aponta para ela
(`titulo_lancamento_id`). O Desfazer de sempre apaga a saída e o valor a
recuperar, sem tocar no título.

Travas: só linha de saída; o PIX e a baixa do título com o mesmo valor; o título
já conciliado com outra linha (se não estiver, o caminho é conciliá-lo nesta);
a saída de um pagamento a maior não conta como título.

Migration `20261202960001_pagamento_em_dobro_num_pix_a_parte.sql` (aditiva: as
funções `titulos_pagos_do_mesmo_valor` e `registrar_pago_em_dobro_pela_linha`);
ações `titulosPagosDoMesmoValor` e `registrarPagoEmDobroPelaLinha`; pop-up
`DialogoPagoEmDobro`.

Pedido do Tiago em 02/12 ("Sim, estenda"), para os pagamentos marcados como
"PAGAMENTO DUPLICADO" / "PAGO EM DUPLICIDADE" na planilha de 09/11 (Santander):
os que vieram num PIX só com o título (PP-00288) já cabiam no pagamento a maior
de sempre; os que vieram em PIX à parte (PP-00281, PP-00299, PP-00616) entram por
aqui.

### ⚠️ A previsão da devolução fica opcional (2026-12-02)

A previsão era obrigatória nos três caminhos (pago a mais, pagamento em dobro e
"os juros eram pago a mais"). Com isso, quem não sabe quando o fornecedor devolve
punha uma data qualquer, e o valor entrava no fluxo de caixa e no saldo previsto
como se fosse voltar naquele dia.

Agora o campo é **"Previsão da devolução (opcional)"** e abre vazio:

- **Sem data:** o valor fica a recuperar (aparece em Contas a Receber e na aba
  Títulos com "—" e "sem previsão"), mas fica **fora do fluxo de caixa** e **fora
  do saldo previsto** da aba Títulos. Devolução, abatimento e Encerrar continuam
  iguais.
- **Com data:** como antes, o valor entra no fluxo de caixa e no saldo previsto
  nesta data.

O Fluxo de caixa já lê só o período escolhido (`fluxo_caixa_do_periodo`, data do
evento entre o início e o fim), e o valor a recuperar não tem job, então nada
sem data aparece lá. Na aba Títulos, a linha sem data não mexe no saldo
(`foraDoSaldo` em `lib/financeiro/planilha-de-titulos.ts`). Em Contas a
Receber, sem data não conta como vencido.

Migration `20261202960002_previsao_do_pagamento_a_maior_opcional.sql`: as três
funções (`registrar_pago_a_mais_pela_linha`, `registrar_pago_em_dobro_pela_linha`
e `reclassificar_juros_como_pago_a_mais`) iguais às do banco, menos a trava "Informe a previsão da devolução.". Pedido do Tiago em 02/12 ("Sim, as duas"):
os pagamentos a maior da Abdon e da MH Studios (24/11) não têm data de devolução.

Conferido no Sandbox (Conta Teste, 02/12): linha de −321,45 de 31/10 registrada
como pagamento em dobro sem data; AV-00020 sem previsão em Contas a Receber e na
aba Títulos, e o saldo previsto igual antes e depois da linha (R$ 236.345,72).

## Em aberto

- O recebido a mais de cliente (a mesma ideia do lado da entrada) não entrou: o
  Tiago não pediu.
- O saldo conciliado e o do banco não batem na produção (saldo inicial R$ 0,00 da
  California Santander em 03/11, linhas ignoradas de R$ 1,18 mi, Contamax). Fazer
  bater é outra etapa, com o OK do Tiago para o que mexer em saldo inicial.
