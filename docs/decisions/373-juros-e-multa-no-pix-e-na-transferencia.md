# 373 — Juros e multa também na baixa por PIX e por transferência

**Data:** 2026-12-30
**Status:** aceita e implementada em 30/12/2026. Conferida no Sandbox.
**Quem decidiu:** Tiago aprovou a mudança da regra; Gustavo aprovou o protótipo, em 30/12/2026.
**Revê:** o item 4 da [196](196-popup-de-baixa-pix-caixas-e-juros-no-boleto.md) (só no boleto).
**Relaciona-se com:** [307](307-diferenca-na-baixa-desconto-e-arredondamento.md) e [309](309-juros-da-baixa-no-centro-do-titulo.md).
**Migration:** nenhuma.

## O problema

A 196 supunha que só o boleto cobra o atraso no próprio pagamento. O fornecedor também cobra juros e recebe por
PIX ou transferência. A baixa manual não tinha onde pôr esse valor: ele virava outro título avulso, sem ligação
com a nota, ou esperava a linha do banco na Conciliação.

## Decisão

1. **"+ Juros e multa" aparece no PIX, na transferência e no boleto**, em PP, avulso e recorrência.
2. **No cartão continua fora:** o item entra inteiro na fatura, e o atraso é cobrado nela.
3. **O resto não muda:** os juros são um lançamento à parte que não quita o título, não vão junto com o desconto
   e saem junto se a baixa for cancelada.
4. **O texto de ajuda** passa a "Só quando o pagamento tiver acréscimo".

## Em aberto

- **Como os juros entram na DRE.** Hoje ficam no centro do título (309). O Gustavo vai validar com o Tiago se os
  de avulso e recorrência sem job deveriam ir para 11 · Despesa com Juros.
- **A correção de baixa pela Conciliação** (decisão 200) ainda só transforma a diferença em juros no boleto. A trava
  é de uma função do banco e pede migration.
- **A baixa pela tela do lançamento avulso** usa outro pop-up, sem juros em nenhuma forma.

## Onde está

- `lib/financeiro/juros-na-baixa.ts` (`formaAceitaJuros`, com teste): a regra única, lida pela tela
  (`components/financeiro/baixa-titulo-dialog.tsx`) e pela action (`darBaixaTitulo`, em `actions-titulos.ts`).
- O banco já aceitava: as funções de baixa só recusam juros no cartão.

## Conferido (Sandbox, 30/12/2026)

- **Avulso por PIX:** R$ 20,00 mais R$ 2,31 de juros. Dois lançamentos ligados, no mesmo centro, e o título quitado.
- **PP por transferência:** R$ 800,00 mais R$ 5,50 de juros, do mesmo jeito.
- **Formas:** o campo aparece no PIX, na transferência e no boleto, e some no cartão.
- **Cancelar a baixa** tirou o principal e os juros nos dois casos; o Sandbox voltou ao estado de antes.
