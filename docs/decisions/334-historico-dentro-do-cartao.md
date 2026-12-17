# 334 — O histórico dentro do cartão cadastrado

**Data:** 2026-12-17
**Status:** aceita e implementada em 17/12/2026. O Gustavo confirmou a aplicação da migration e a
ciência do Tiago no mesmo dia.
**Quem decidiu:** Gustavo, pelo protótipo "Cartões · Histórico dentro do cartão"
(https://claude.ai/artifact/KMh87B8AEZ8r59CXLo9pHt), aprovado em 17/12/2026.
**Relaciona-se com:** [093](093-o-item-entra-na-fatura-na-confirmacao-do-pagamento.md) (a aba Cartão),
[316](316-historico-dos-cartoes.md) (o histórico dos cartões).
**Migration:** `20261217970001_cartao_finais_anteriores.sql`.

## O que é

As faturas da planilha passam a abrir também pelo cartão cadastrado, nas mesmas setas e no mesmo
calendário das faturas do sistema. O Histórico continua como estava: são dois caminhos para os
mesmos lançamentos, e o que se classifica num aparece no outro.

## As regras

1. **De quem é a fatura.** O cartão fica com as do próprio final e as dos finais que substituiu
   (`cartoes_credito.finais_anteriores`), marcados em "Cartões que este substituiu", no cadastro.
2. **Um final tem um dono só.** A gravação recusa o final que já é de outro cartão. Se ainda assim
   houver dois, vence o cartão de que ele é o final atual.
3. **O mês.** Dentro do cartão, a competência é o mês do fechamento, como na fatura do sistema; no
   Histórico, é o do vencimento. A fatura da planilha traz o vencimento escrito ao lado.
4. **As duas no mesmo mês.** Dentro do cartão vale a do sistema; a da planilha segue no Histórico.
   As duas nunca se somam.
5. **Onde o cartão abre.** Na fatura em curso; sem ela, na última da planilha; sem nenhuma, no mês
   de hoje.
6. **Só consulta e classificação.** A fatura da planilha não fecha, não reabre, não exporta e não
   vira título.
7. **A capa.** Cada cartão traz a cor do banco e a bandeira. **Ativos** reúne os cadastrados e os
   que a planilha mostra em uso sem cadastro (borda tracejada). **Encerrados** reúne os demais da
   planilha, inclusive o que está inativo no cadastro. O inativo sem fatura na planilha não aparece.

A seleção é de cada cartão, na tela, e não da migration: os finais reais não entram no repositório.

## Conferido no Sandbox em 17/12/2026

Cartão de teste com dois finais substituídos: jan/26 tem fatura nos dois e soma R$ 101.633,39, igual
ao banco. A classificação feita pelo cartão apareceu no Histórico. Com uma fatura aberta em dez/26
(AV-00029, R$ 123,45), o cartão abre nela, e as setas passam para as da planilha e voltam.

## O que fica para depois

- O cartão cadastrado sem lançamento na planilha abre sem fatura até a base trazê-los.
- O banco é texto livre no cadastro. O que `components/financeiro/marca-do-cartao.tsx` não
  reconhece aparece em grafite.
