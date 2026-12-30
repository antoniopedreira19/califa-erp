# 372 — Alterar a data prevista em lote na Movimentação

**Data:** 2026-12-29
**Status:** aceita e implementada em 29/12/2026. Conferida no Sandbox.
**Quem decidiu:** Gustavo, em 29/12/2026, sobre o protótipo.
**Relaciona-se com:** [329](329-data-prevista-em-lote.md) (a mesma regra, em Títulos a Pagar), [331](331-data-de-vencimento-no-avulso.md) e [371](371-trocar-a-conta-prevista-em-lote.md) (a seleção e a barra).
**Migration:** nenhuma.

## O problema

Lançamentos adiados continuavam "atrasados" na Movimentação. Para mudar a data, era preciso sair da tela, e a pagar e a receber se mudavam em telas separadas.

## Decisão

1. **"Alterar data" na barra da seleção**, ao lado de "Trocar conta". A pagar e a receber vão juntos, com **uma data só** para todos.
2. **A lista do pop-up** mostra todos os marcados, com vencimento, data prevista de hoje e a nova.
3. **O que não muda:** vencimento, valor e 1ª data prevista. Permissão, travas e auditoria são as do lápis de cada tipo.
4. **Data depois do vencimento avisa, não impede:** no a pagar, a baixa pede multa e juros; no a receber, a inadimplência segue contando pelo vencimento.
5. **Quem muda:** PP, avulso (a pagar e a receber), recorrência e título a receber. **Desembolso, devolução de verba e fatura de cartão ficam**, com o motivo na lista: não têm lápis de data prevista.
6. **Uma falha não interrompe as outras.** Quem mudou sai da seleção; quem ficou continua no pop-up.

## Consequência

A data prevista é o mesmo campo de Contas a Pagar, Contas a Receber e Fluxo de Caixa: muda em todas. Com a conta por empresa configurada (decisão 369), a sugestão segue a nova data, e o lançamento pode passar para outra conta.

## Onde está

- `data-em-lote.tsx` (pop-up), `data-em-lote-regras.ts` (por onde muda cada tipo, com teste) e `actions-data-em-lote.ts`, na Conciliação. A tela manda de 10 em 10 e relê a página uma vez no fim.
