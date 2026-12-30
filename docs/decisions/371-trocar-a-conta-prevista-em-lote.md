# 371 — Trocar a conta prevista de vários lançamentos de uma vez

**Data:** 2026-12-29
**Status:** aceita e implementada em 29/12/2026. Conferida no Sandbox.
**Quem decidiu:** Gustavo, em 29/12/2026, sobre o protótipo.
**Relaciona-se com:** [299](299-movimentacao-da-conta.md), [368](368-movimentacao-sistema-e-banco-separados.md) e [369](369-contas-por-empresa-e-conciliacao-em-uma-tela.md).

## O problema

O ⇄ da Movimentação troca a conta de um lançamento em aberto por vez. Tirar da BB California 23 recebimentos atrasados, de dias em que ela não teve movimento, exigiu uma migration.

## Decisão

1. **O lançamento previsto ou atrasado ganha uma caixa de seleção.** O já baixado não tem caixa. Sem nenhum em aberto na página, a coluna some.
2. **A seleção atravessa página, filtro e busca da mesma conta.** Trocar de conta, ou concluir uma ação na tela, limpa a seleção.
3. **"Trocar conta" abre a lista de todos os marcados**, inclusive os que o filtro escondeu, com a conta de destino. A conta atual não aparece entre as opções.
4. **Troca todos ou nenhum**, no máximo 500 por vez. Vale a regra do ⇄: admin e financeiro, conta ativa da mesma empresa, uma linha de auditoria por lançamento.
5. **"Voltar à sugerida"** aparece quando todos os marcados têm conta escolhida.
6. Muda só a conta em que eles aparecem. Valor, datas, status e saldo realizado não mudam. O ⇄ da linha continua.

## Onde está

- `conta-em-lote.tsx` (caixa, barra e pop-up) e `movimentacao.tsx`, na Conciliação.
- `trocarContaPrevistaEmLote`, em `actions-movimentacao.ts`.
- `trocar_conta_prevista_em_lote` (migration `20261229160001`), que chama `trocar_conta_prevista` para cada um.
