# 364 — PP parcelada com condição negociada com o fornecedor

**Data:** 2026-12-23
**Status:** aceita e implementada em 23/12/2026. Conferida no Sandbox: a PP-00974 (TES-1001/26) foi gerada pelo GP com 3 parcelas negociadas (15/01, 13/02 num sábado, 15/03/2027), editada, enviada ao financeiro e aprovada pelo admin com a 2ª parcela em 15/02; os 3 títulos nasceram nas datas certas. **Revista pela [366](366-pp-negociada-passa-por-aprovacoes.md) em 29/12/2026:** com a regra ligada em Aprovações, a condição passa antes por Aprovações (§8).
**Quem decidiu:** Gustavo, em 23/12/2026, com o OK do Tiago (dono do módulo de PP). Protótipo aprovado no mesmo dia (https://claude.ai/artifact/Teh2WnmQndRhBx5VvThQJT), em quatro rodadas.
**Revê:** a [077](077-o-prazo-da-pp-cai-em-janela-e-a-pp-pode-ser-urgente.md) (prazo e parcelas só em janela), a [157](157-prazo-de-envio-da-pp.md) (data-limite de envio) e a [172](172-quarta-de-excecoes-na-pp-urgente.md) §2 (as parcelas pulam uma janela), **só para a PP com a condição negociada ligada**. A [313](313-aprovar-e-reverter-pps-em-lote.md) (aprovação em lote) não aprova essa PP.
**Migration:** `20261223993001_pp_condicao_negociada.sql` (aplicada em 23/12/2026 como `pp_condicao_negociada`). O texto dela e dois comentários no banco citam a "decisão 357": o número mudou para 364 porque outras frentes publicaram a 357 e a 358 antes deste push. Os comentários no banco foram corrigidos em 28/12/2026 pela `20261228993001_pp_condicao_negociada_decisao_364.sql`.

## O problema

Na PP parcelada, a produção só conseguia lançar as datas nas janelas (08 e 20), com cada parcela pulando uma janela. Quando o fornecedor negocia outras datas, a produção lançava as janelas e o financeiro corrigia por fora, na aprovação ou na repactuação de cada parcela, sem registro do que foi combinado nem do porquê. A aprovação de hoje (`aprovar_pp_com_data`) ainda desloca todas as parcelas pelo mesmo número de dias, o que desfaz qualquer espaçamento negociado.

## A regra

| # | Tema | Regra |
|---|---|---|
| 1 | Quando vale | Só na PP com 2 ou mais parcelas, pela opção **"Condição negociada com o fornecedor"**. Não vale no cartão corporativo (as parcelas são as da fatura). Sem a opção, nada muda. |
| 2 | Datas | Qualquer dia, em ordem crescente, uma por parcela. A regra de pular uma janela não vale. |
| 3 | Valores | O % ou o R$ de cada parcela, como já era (decisão 138); a última fecha os 100%. |
| 4 | Dia não útil | Sábado, domingo ou feriado nacional do cadastro do Fiscal é aceito, com o alerta "dd/mm/aaaa é sábado: precisa ser ajustada. O financeiro ajusta na aprovação." |
| 5 | Comprovante | Obrigatório para gerar e para enviar: a proposta, o e-mail ou a mensagem do fornecedor. É um anexo da PP do tipo **Negociação** (`negociacao`), que sobe pelo campo da condição e fica fora da lista de documentos. |
| 6 | Justificativa | Obrigatória, mínimo de 20 caracteres (constraint `pedidos_compra_condicao_negociada_justificada`). |
| 7 | Prazo de envio | Até 15 dias corridos antes da 1ª parcela; caindo em feriado nacional, o dia anterior. O atalho "Atualizar vencimento" (que oferece janelas) não vale: com o prazo perdido, a produção edita a PP e combina novas datas. |
| 8 | Aprovação | Revista pela 366: com a regra ligada, a condição passa antes por Aprovações, e só a lista decide. Pelo financeiro, na aprovação de sempre, com a marca "Condição negociada", a justificativa e o comprovante. Rejeita como sempre. |
| 9 | Datas na aprovação | Uma data por parcela (`aprovar_pp_negociada`). Só a parcela em dia não útil pede a data de pagamento, e só dia útil entre a anterior e a seguinte; as outras ficam como foram negociadas. A RPC confere tudo de novo. |
| 10 | Em lote | A PP negociada não é aprovada em lote: `aprovar_pp_com_data` a recusa ("aprove pela tela da PP, parcela a parcela"). Na fila "Seguir para aprovação" ela abre a tela dela, como as outras. |

Exemplo: R$ 30.000 em 3 parcelas de R$ 10.000, em 15/01, 13/02 (sábado) e 15/03/2027. A PP precisa chegar ao financeiro até 31/12/2026 com o comprovante. Ao aprovar, o financeiro escolhe 15/02 para a 2ª; 15/01 e 15/03 não mudam.

## Onde mora

- **Banco** (migration acima): colunas `condicao_negociada`, `condicao_negociada_justificativa`, `condicao_negociada_por`, `condicao_negociada_em` em `pedidos_compra`, no molde da urgência; valor `negociacao` no enum `documento_tipo`; função `aprovar_pp_negociada(pp, datas[])`; `aprovar_pp_com_data` recusa a PP negociada.
- **Regra das datas:** `lib/calculos/condicao-negociada.ts` (dia não útil, limite de envio, ordem e a trava do servidor `erroDasDatasNegociadas`), com testes.
- **Servidor:** `actions-pp.ts` — `camposDaCondicaoNegociada` (como `camposDeUrgencia`), `validarVencimentosNasJanelas` com o modo negociado, o comprovante cobrado na geração, na edição e no envio, o reenvio da rejeitada com a condição; `actions-titulos.ts` — `datas_das_parcelas` na aprovação e a chamada da RPC nova.
- **Telas:** o formulário da PP (`condicao-negociada-field.tsx`, `parcelas-da-pp.tsx`, `gerar-pp-drawer.tsx`), o painel do item e a aba PPs (prazo de envio), a lista de PPs do financeiro (selo "negociada" em cinza), o dossiê (selo "condição negociada", a marca do dia não útil e o quadro da negociação) e o pop-up de aprovação (`datas-negociadas.tsx`).

## Fora desta decisão

- O PDF da PP continua como está (as parcelas já saem com as datas).
- A repactuação da data de uma parcela já aprovada, em Títulos a Pagar, segue livre como antes.
