# 369 — Conta de pagamentos e de recebimentos por empresa, e a Conciliação sem as outras abas

**Data:** 2026-12-29
**Status:** aceita e implementada em 29/12/2026. Conferida no Sandbox.
**Quem decidiu:** Gustavo, em 29/12/2026, com o acordo do Tiago sobre o protótipo.
**Relaciona-se com:** [299](299-movimentacao-da-conta.md), [356](356-baixar-e-cancelar-baixa-na-movimentacao.md), [358](358-conferencia-da-conta-sem-extrato.md), [367](367-aplicacao-automatica-fora-da-baixa.md) e [368](368-movimentacao-sistema-e-banco-separados.md).

## O problema

- A conta sugerida para o título em aberto era a mesma para o grupo todo, e cada empresa paga e recebe pelas suas.
- Sem a conciliação pelo OFX no dia a dia, a tela da conta tinha quatro abas e só uma em uso.

## Decisão

1. **Contas por empresa**, em Cadastros do financeiro: por qual conta cada empresa paga e em qual recebe. Vazio, vale a do grupo. Admin e financeiro mudam, com auditoria.
2. **A mudança vale para o que vence do dia dela em diante.** O título vencido antes continua na conta que valia no vencimento dele, e o pago não muda. Uma nova mudança segue a mesma regra, a partir do seu dia.
3. **Ordem da sugestão:** a conta que o Financeiro escolheu no título; a informada no lançamento avulso; a da empresa; a do grupo. A tela diz qual foi.
4. É só sugestão: a baixa continua escolhendo a conta real. Cartão, conta inativa e aplicação automática não entram na lista. Conta inativada depois devolve o título à do grupo.
5. **A conta abre direto na Movimentação, sem barra de abas.** Extrato, Títulos e Conciliação automática ficam ocultos, não apagados: abrem pelo endereço, com `&aba=extrato`, `&aba=titulos` e `&aba=banco`. *(A Conciliação automática voltou à tela em 30/12/2026, como "OFX": decisão [375](375-ofx-e-a-tela-principal-de-conciliar.md).)*
6. **"Novo lançamento" passa para a Movimentação.** No "Criar e dar baixa", a baixa abre em seguida com a conta da tela. A guia de imposto se paga em Fiscal › Impostos a Pagar.
7. A Remessa Santander fica oculta junto com a aba Títulos.

## Consequências

- O lançamento já conciliado com uma linha do extrato importado não se desfaz pela Movimentação. Só pela Conciliação automática, pelo endereço.
- O painel do financeiro na Home ainda mostra "Extrato a conciliar" e o atalho "Importar extrato".

## O que falta

Nada. A entrada por Contas e a corrente com a aplicação automática numa conta só vieram na [370](370-entrada-por-contas-e-corrente-com-aplicacao.md).

## Onde está

- `app/(app)/financeiro/cadastros/contas-por-empresa/`.
- `movimentacao_contas_da_empresa`, `definir_contas_da_empresa` e `movimentacao_da_conta` (migration `20261229120001`).
- `abas-da-conta.tsx` e `page.tsx` da Conciliação: a barra oculta e a aba padrão.
