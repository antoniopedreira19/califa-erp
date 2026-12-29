# 366 — A PP com condição negociada passa por Aprovações

**Data:** 2026-12-29
**Status:** aceita e implementada em 29/12/2026. Conferida no Sandbox: com a regra ligada e o GP de teste na lista, a PP-01001 (TES-1001/26, 3 parcelas de R$ 400 em 20/01, 13/02 num sábado e 22/03/2027) foi enviada a Aprovações pelo produtor, o admin fora da lista viu o pedido sem os botões, o GP aprovou, a PP foi gerada, a edição de uma data ficou barrada, o envio ao financeiro passou e a tela da PP no Contas a Pagar mostrou quem aprovou.
**Quem decidiu:** Gustavo, em 29/12/2026, com o OK do Tiago (dono do módulo de PP e de Aprovações). Protótipo aprovado no mesmo dia (https://claude.ai/artifact/U5z84sYUNLsHQivNeCFYjE).
**Revê:** a [364](364-pp-parcelada-com-condicao-negociada.md) §8 (quem aprova a condição). As outras regras da 364 continuam.
**Migration:** `20261229993001_pp_negociada_passa_por_aprovacoes.sql` (aplicada em 29/12/2026 como `pp_negociada_passa_por_aprovacoes`).

## O problema

Na 364, a condição negociada com o fornecedor ia direto ao financeiro, que aprovava o pagamento e a condição na mesma tela. Quem pediu a demanda quer que a condição passe antes por uma aprovação própria, de uma pessoa escolhida, com o registro de quem aprovou para consulta.

## A regra

| # | Tema | Regra |
|---|---|---|
| 1 | Quando vale | Com a regra **"Condição negociada com o fornecedor"** ligada em Aprovações › Configurações (seção PPs) e ao menos uma pessoa na lista. Nasce desligada: sem ela, vale a 364 como estava. |
| 2 | O fluxo | A produção preenche a PP com a condição e o "Gerar PP" vira **"Solicitar aprovação"**: a PP fica a emitir e vai para Aprovações, com a justificativa como motivo. Aprovada, gera; depois segue o envio ao financeiro como sempre. |
| 3 | Quem aprova | **Um só, da lista** escolhida nas Configurações (no lançamento: Nat, Quinho e Kika). Quem está na lista precisa ser membro de Aprovações. Administrador fora da lista vê o pedido, mas não aprova nem devolve. |
| 4 | Administrador | O administrador que **gera** a PP aprova direto, pela regra "administrador aprova direto" (`comite_config.admin_direto`). Vale quem gerou (`emitida_por`). |
| 5 | Depois da aprovação | O financeiro aprova o pagamento como na 364 e ajusta só a parcela em dia não útil (opção A). |
| 6 | Mudou, pede de novo | Mudar data, valor ou número de parcelas depois da aprovação pede Aprovações de novo. Na PP a emitir, o botão volta a ser "Solicitar aprovação"; na PP gerada, a edição dessas partes fica barrada (cancelar e refazer). Outros campos (serviço, anexos) não pedem nova aprovação. A PP reemitida herda a aprovação se as parcelas forem as mesmas. |
| 7 | Registro | O histórico da PP ganha o evento **"Condição negociada aprovada em Aprovações"**, com quem decidiu e quando, e a tela da PP no Contas a Pagar mostra "Aprovada em Aprovações por … · data" no quadro da condição. No painel do item, segue o "Aprovada pelo Comitê — nome, data" de sempre. |
| 8 | Junto com o orçado | A PP negociada que também passa do orçado vai num pedido só; a lista decide, e a consulta mostra as duas coisas. |

## Exemplo

Uma PP de R$ 30.000 em 3 parcelas, em 15/01, 13/02 (sábado) e 15/03/2027, gerada pela produção:

1. A produção solicita a aprovação até 31/12/2026 (o prazo de envio da 364 continua contando da 1ª parcela).
2. Uma pessoa da lista aprova em Aprovações.
3. A produção gera a PP e envia ao financeiro.
4. O financeiro aprova o pagamento e muda só a parcela de 13/02 para um dia útil.

Se, antes de gerar, a produção mudar a 3ª parcela para 22/03, o botão volta a "Solicitar aprovação".

## Onde mora

- **Banco:** `comite_negociada_config` e `comite_negociada_aprovadores` (escritas só por `salvar_negociada_do_comite`); `comite_negociada_aprovadores_ids` (lista com a regra ligada); `comite_retrato_da_pp` guarda `parcelas_negociadas` no retrato do pedido; o gatilho `trg_comite_pedidos_zy_negociada` só deixa a lista decidir; `comite_pedido_negociado_aprovado` e `parcelas_negociadas_iguais` dizem se há aprovação com estas parcelas (cadeia do refazer); o gatilho `trg_pp_confere_negociada_no_envio` recusa o envio (`gerada`/`rejeitada` → `em_avaliacao`) sem ela; `trg_pp_registra_condicao_aprovada` grava o evento `condicao_aprovada`.
- **Código:** `lib/comite-negociada.ts` (+ teste), `lib/data/comite.ts`, `app/(app)/comite/` (Configurações, caixa, barra de decisão, consulta da PP), `realizado/gerar-pp-drawer.tsx`, `painel-pps-item.tsx`, `condicao-negociada-field.tsx`, `actions-pp.ts` (gerar, solicitar, editar), `job-item-realizado-table.tsx`, `contas-a-pagar/pp-dossie.tsx`, `lib/data/eventos-da-pp.ts`.

## Fora desta decisão

- A barra de decisão fica atrás da consulta da PP quando a planilha do job é curta e a página não rola (já era assim antes desta decisão; não foi mexida).
