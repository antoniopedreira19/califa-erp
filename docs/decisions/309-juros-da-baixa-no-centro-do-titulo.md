# 309 — Os juros e a multa da baixa ficam no centro de custo do título

**Data:** 2026-12-14
**Status:** aceita e implementada em 14/12/2026.
**Quem decidiu:** Tiago, em 13/12/2026, durante a correção dos títulos a pagar
duplicados: "quando lançamos essa diferença como juros, ela ainda deve entrar
como um custo operacional, não como resultado financeiro, porque as PPs se
tratam da operação. […] Não é para entrar no resultado financeiro." E em
14/12: "essas despesas com juros devem manter o mesmo tipo e subtipo para que
não percam a sua classificação, e acompanhem a baixa e a conciliação do
título de origem em si."
**Revê:** o item 6 da [196](196-popup-de-baixa-pix-caixas-e-juros-no-boleto.md)
(os juros iam sempre para 11 · Despesa com Juros · 999).
**Relaciona-se com:** [307](307-diferenca-na-baixa-desconto-e-arredondamento.md)
(o Realizado do job, que passou a ter os juros em 14/12, revisão da regra B), [290](290-pagamento-a-maior-busca-e-saldos-na-conciliacao.md)
(juros reclassificados como pagamento a maior).
**Migrations:** `20261214600001_juros_da_baixa_no_centro_do_titulo.sql` e
`20261214600002_juros_de_pp_antigos_no_centro_do_titulo.sql`.

## O problema

O boleto de PP pago com atraso (PP-00641, +R$ 29,39; PP-00886, +R$ 2,24) tinha
os juros mandados para 11 · Despesa com Juros, o resultado financeiro. A PP é
operação: os juros dela são custo do job. A planilha do financeiro já os
lançava assim, somados ao principal (os 7 de PP até 13/12 estão em CO · Job).
E a Conciliação dia a dia não conseguia corrigir: `trocar_centro_dos_lancamentos`
ignorava a origem `juros_baixa`, e a tela dizia "ok" sem mudar nada.

## A regra

1. **Os juros e a multa ficam no mesmo tipo e subtipo da baixa**, que é o do
   título. Vale para PP, avulsa e recorrência (as três passam por
   `_lancar_juros_da_baixa`). O job, o fornecedor, a regional e a empresa já
   vinham da baixa (196, itens 6 e 10).
2. **Os juros acompanham a baixa na conciliação.** Trocar o centro da baixa
   troca o dos juros dela; escolher os juros sozinhos leva a baixa junto. No
   banco eles são uma linha só (196, item 9).
3. **Desfazer os juros reclassificados como pagamento a maior** devolve os
   juros com o centro da baixa, e não com o que tinham antes (que podia ser o
   11 da regra antiga).
4. **11 · 999 fica só como reserva**, para a baixa sem centro. Em 14/12, nenhuma
   das 1.918 baixas de PP e de avulsa está assim.

## O que fica igual

- A multa e os juros do **imposto** (`baixar_imposto`) continuam em
  11 · Despesa com Juros.
- **Título a receber** não tem juros na baixa (a trava do banco só aceita juros
  em PP e avulsa).
- Os juros **nunca quitam o título**, e cancelar a baixa os apaga junto (196).
- O **Realizado do job** passa a ter os juros (revisão da regra B da 307, Tiago,
  14/12/2026): o item da PP soma os juros e a multa das baixas dela, e a
  produção vê os juros no pago da PP. Migration
  `20261214950001_juros_da_baixa_no_realizado_do_item.sql`: muda
  `recalcular_realizado_do_item` e `realizado_em_pps_das_linhas_do_job`, cria o
  gatilho `trg_lancamento_juros_*` (juros que nascem, somem, mudam de valor ou
  são reclassificados recalculam o item) e recalculou os 7 itens com juros (8
  juros em 6 jobs, R$ 617,60). Dois itens passaram do orçado: Seguro do
  AMB-1041/26 (+2,24) e Catering do GOO-1011/26 (+283,40).
- A **DRE** lê a planilha (304), que já põe esses juros no centro do título.

## Os juros que já existiam

Em 14/12 eram 7 juros de PP, todos em 11 · 999, somando R$ 477,47: PP-00264
(9,76), PP-00726 (1,77), PP-00727 (2,76), PP-00641 (29,39), PP-00692 (148,15),
PP-00886 (2,24) e PP-01298 (283,40). Nenhum de avulsa ou recorrência.
Com o OK do Tiago (14/12, "Sim, os dois"), os 7 passaram para 02 · Custo
Operacional · 999 Geral (provisório), com uma linha em `audit_events` cada
(migration `20261214600002_juros_de_pp_antigos_no_centro_do_titulo.sql`).

## Como ficou no código

- Banco: `_lancar_juros_da_baixa`, `trocar_centro_dos_lancamentos` e
  `_desfazer_pagamento_a_maior_da_linha` (só a volta do centro).
- Textos que diziam "11 · Despesa com Juros" para os juros da baixa: o popup de
  baixa (`components/financeiro/baixa-titulo-dialog.tsx`), os avisos depois da
  baixa (`contas-a-pagar/titulos-pagar-list.tsx`, `conciliacao/aba-titulos.tsx`),
  a correção da baixa e o pagamento a maior na conciliação
  (`banco-dialogos.tsx`, `pago-a-mais-dialogos.tsx`), o motivo do motor
  (`lib/conciliacao/motor.ts`), os detalhes do título
  (`detalhes-do-titulo/botao-detalhes.tsx`) e a regra do Realizado
  (`lib/financeiro/diferenca-na-baixa.ts`, `components/financeiro/pago-da-pp.tsx`).
