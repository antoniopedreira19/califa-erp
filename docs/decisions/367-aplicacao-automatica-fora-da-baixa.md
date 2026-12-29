# 367 — A aplicação automática sai da lista de contas da baixa

**Data:** 2026-12-29
**Status:** aceita e implementada em 29/12/2026. Conferida no Sandbox.
**Quem decidiu:** Gustavo, em 29/12/2026. Mexe em diálogos da frente do Tiago, que será avisado.
**Relaciona-se com:** [249](249-conta-corrente-com-aplicacao-automatica.md) (o par corrente + aplicação).

## O problema

O financeiro deu baixa em pagamentos escolhendo a "Santander ContaMax California" no lugar da "California Santander" duas vezes em três semanas: 92 em 08/12 (migration `20261214301001`) e 74 em 29/12 (`20261229110001`). A ContaMax é a aplicação automática da corrente, e nenhum pagamento sai dela. Na conta errada, a baixa não acha a linha do banco e o saldo das duas contas fica errado.

## Decisão

1. **Na baixa, a aplicação automática não aparece na lista de contas.** É a conta com "Aplicação automática da conta" preenchida no cadastro (`conta_corrente_id`): ContaMax e Rende Fácil. A XP California e a XP GoCrazy, que não têm par, continuam na lista.
2. **Vale para** a baixa a pagar, a receber, em lote, da guia de imposto, da avulsa (página do título) e para o recebimento antes da NF.
3. **Baixa aberta de dentro da aplicação** (na Conciliação) vem com a corrente dela escolhida.
4. **Exceção: o rendimento**, que é baixado na própria aplicação e segue com a conta travada.
5. A transferência entre contas, o "Informar saldo do banco" e o estorno não mudam.

## O que fica de fora

A trava é da tela. O banco ainda aceita a baixa numa aplicação automática vinda de outro caminho; travar também nas funções de baixa pede migration no módulo do Tiago e fica para combinar com ele.

## Como fica no código

- `lib/financeiro/contas-da-baixa.ts` (novo, com teste): `contasDaBaixa` e `contaInicialDaBaixa`, a regra num lugar só.
- Usam a regra: `baixa-titulo-dialog.tsx`, `baixa-em-lote.tsx`, `baixa-recebimento-dialog.tsx`, `recebimento-antes-nf-dialog.tsx`, `baixar-avulsa-modal.tsx` e `fiscal/impostos/dialogos.tsx`.
- `ContaDaBaixaDeImposto` e a conta do lote ganham `conta_corrente_id`, obrigatório.
