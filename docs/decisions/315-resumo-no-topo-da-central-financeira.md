# 315 — O Resumo no topo da Central Financeira

**Data:** 2026-12-15
**Status:** aceita e implementada em 15/12/2026.
**Quem decidiu:** Gustavo pediu e aprovou o visual pelo protótipo "Resumo do Financeiro"
(https://claude.ai/artifact/KnTPKCJYnsYoeJFmV9kyyM), com blocos coloridos. As duas regras
abaixo foram levadas ao Tiago pelo Gustavo, que confirmou a aprovação em 15/12/2026.
**Relaciona-se com:** [016](016-titulos-a-pagar-e-baixa-por-parcela.md) (a data repactuada),
[124](124-recebimento-avulso-transferencia-e-rendimento.md) (o recebimento avulso),
[290](290-pagamento-a-maior-busca-e-saldos-na-conciliacao.md) (o valor a recuperar sem previsão),
[307](307-diferenca-na-baixa-desconto-e-arredondamento.md) (a diferença na baixa).
**Migration:** nenhuma.

## O que é

A Central (`/financeiro`) abre com o resumo do dia, acima dos cartões: o saldo em contas,
o gráfico dos próximos 10 dias, o que se paga e se recebe hoje e os maiores atrasos a
receber. As setas, e o clique no gráfico, trocam o dia.

Desde 23/12/2026, o quadro de Receber fica em cima e o de Pagar embaixo.

## As regras

1. **O título a pagar vence pela data repactuada**, não pela original. Quem negociou um
   prazo novo não está atrasado.
2. **O recebimento vencido não conta no saldo previsto.** A previsão dele rola sozinha de
   semana em semana, e quase tudo que está em atraso cairia nos 10 dias seguintes como
   dinheiro certo. Ele aparece no quadro "Receber hoje", em "sendo R$ X em atraso". O
   Fluxo de Caixa continua contando: os saldos previstos das duas telas são diferentes.
3. **O a pagar em atraso sai hoje** no saldo previsto.
4. **"Hoje" junta o que é do dia com o atrasado.** Outro dia mostra só o dele.
5. O a receber está em atraso pelo **vencimento** da nota (que não muda); antes disso, o dia
   dele é o da previsão.
6. O a pagar se agrupa por **centro de custo** (o tipo do plano); o a receber, por
   **cliente**, porque por centro quase tudo seria Receita.
7. O saldo é o de `fc_saldos_por_conta`, o mesmo do Fluxo de Caixa, sem as contas de
   cartão. Corrente e aplicado aparecem separados.

## Os cliques

Cada nome e valor abre a lista já recortada, e a barra "Mostrando" mostra o total, com
"Ver todos" para voltar à lista inteira.

| Clique | Destino |
|---|---|
| Saldo | Conciliação, na lista das contas (o saldo soma todas) |
| Total do quadro, ou o fundo dele | `?vence=hoje` ou `?vence=AAAA-MM-DD` |
| "sendo R$ X em atraso" | `?vence=atrasados` |
| Centro de custo ou cliente | o mesmo, com `&grupo=<id>` |
| Um título dos atrasos | `?titulo=<id>` |

O Resumo e as listas usam a **mesma função** (`casaRecorte`, em `lib/financeiro/resumo.ts`):
é o que faz o total da lista ser o número clicado. Mudou a regra, muda nos dois.

O aviso "Contas a receber vencidas" da Home (administrador e financeiro) usa a mesma regra e
o mesmo link desde 15/12/2026: conta pelo vencimento e abre `?vence=atrasados`. Antes ele
contava pela previsão, que rola todo dia, e dava sempre zero. O atalho antigo
`?filtro=vencidas` das duas telas ainda funciona, mas nada no sistema aponta para ele.

O aviso "Contas a pagar vencidas" segue a mesma linha: conta pela data repactuada os títulos
que a lista mostra (a fatura de cartão fechada é um título; o que está dentro dela, não) e
abre `?vence=atrasados`.

## Fora do Resumo

- **Impostos a pagar** ficam no Fiscal, fora de Contas a Pagar, e não entram nos quadros nem
  no saldo previsto. Em 15/12/2026 não havia nenhum em aberto.
- **Transferências e mútuos** entre contas: não mudam o total.
- **Previsões** de job e da planilha: o Resumo é só de título em aberto.

## Onde está

- `lib/financeiro/resumo.ts` (a regra, com testes em `resumo.test.ts`).
- `app/(app)/financeiro/_resumo/`: `carregar.ts` (a leitura), `resumo-financeiro.tsx`,
  `grafico-dez-dias.tsx`, `titulos-da-lista.ts` e `barra-do-recorte.tsx`.
- As listas: `contas-a-pagar/titulos-pagar-list.tsx` e `contas-a-receber/titulos-list.tsx`
  (`recorteInicial`).

Origem nova em Títulos a Pagar ou a Receber entra também em `carregar.ts`.
