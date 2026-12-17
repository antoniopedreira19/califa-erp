# 331 — No lançamento avulso, o campo se chama "Data de vencimento"

**Data:** 2026-12-17
**Status:** aceita e implementada em 17/12/2026, conferida no Sandbox.
**Quem decidiu:** Gustavo, pelo protótipo "Lançamento avulso: Data de vencimento"
(https://claude.ai/artifact/KQ9UfFwVDyQx5HQMQPBSM9), com o ok do Tiago informado por ele.
**Revê:** o rótulo da [082](082-a-despesa-sem-job-nasce-com-rateio-e-a-recorrencia-vira-titulo-30-dias-antes.md)
(revisão de 26/10/2026). A obrigatoriedade continua.
**Migration:** nenhuma.

## O problema

O formulário do avulso chamava de "Data prevista de pagamento" a data que a lista de Títulos a Pagar mostra
como **Data de vencimento** (decisão 321). A lista também tem a Data prevista, que é outra: a do lápis.

## Decisão

1. O campo passa a se chamar **Data de vencimento** em três lugares: no formulário (criar e editar), nos
   detalhes do título e no histórico de mudanças. As mensagens de campo vazio acompanham.
2. **Só o nome muda.** A coluna continua `contas_avulsas.data_prevista_pagamento`, e a data prevista
   (`data_pagamento`) segue acompanhando a edição só enquanto ninguém a alterou pelo lápis ou em lote.
3. O histórico antigo aparece com o nome novo: o banco guarda o campo, e o rótulo é da tela.
4. No cartão nada muda: o campo é a "Data da compra".

## Conferido no Sandbox (17/12/2026)

Edição da data com o registro no histórico, campo vazio recusado, formulário de lançamento novo. A data do
título de teste voltou à original.
