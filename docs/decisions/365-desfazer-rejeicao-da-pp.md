# 365 — Desfazer a rejeição da PP no Contas a Pagar

**Data:** 2026-12-29
**Status:** aceita e implementada em 29/12/2026.
**Quem decidiu:** Gustavo, em 29/12/2026, nas quatro perguntas de regra e aprovando o protótipo ("Aprovado, implemente").
**Complementa:** a [253](253-reverter-aprovacao-no-contas-a-pagar.md) (reverter a aprovação), que não tinha volta para a rejeição; e a [153](153-pp-a-emitir.md) (a rejeitada se reemite).
**Migrations:** `20261229100003` (a função e o evento novo) e `20261229100004` (o evento das PP-02277 e PP-02481).

## O problema

A PP rejeitada pelo financeiro só tinha duas saídas, ambas da produção: reemitir (decisão 153) ou cancelar. Quando o financeiro rejeitava sem querer, a PP só voltava por migration: foi o caso da PP-02277 e da PP-02481, em 29/12/2026 (`20261229100001` e `20261229100002`).

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Quem | Financeiro e administrador, conferidos na action e no banco |
| D2 | O quê | A PP `rejeitada`, seja a rejeitada na avaliação, seja a reprovada depois de aprovada. As duas voltam para **Em avaliação**. O desembolso rejeitado fica de fora |
| D3 | Até quando | Enquanto a produção não agiu. O "Reemitir PP" cancela a rejeitada na mesma hora, e o cancelamento também tira a PP de rejeitada: depois disso o botão some. O banco ainda recusa se houver PP a emitir refazendo esta PP |
| D4 | Motivo | Obrigatório, de 10 a 500 caracteres, como no "Reverter aprovação" |
| D5 | Onde | No rodapé da tela da PP rejeitada, no Contas a Pagar, no mesmo lugar do "Reverter aprovação" da PP aprovada |
| D6 | Histórico | Evento novo `rejeicao_desfeita`: "Rejeição desfeita" no histórico do financeiro e "Rejeição desfeita pelo financeiro" na linha do tempo da produção, com o motivo. A rejeição continua registrada |
| D7 | Casos de antes | As PP-02277 e PP-02481, desfeitas por migration antes do evento existir, passam de "Reenviada ao financeiro" para "Rejeição desfeita" |

## Como fica

- **O que volta na PP:** o inverso exato da rejeição (`status`, `rejeitada_em`, `rejeitada_por` e `motivo_rejeicao`). Na reprovada, a marcação "aprovar pagamento fora do cadastro" também sai, como no "Voltar para avaliação" da 253, para ser marcada de novo na próxima aprovação.
- **A tela:** depois de desfazer, a tela da PP continua aberta, já em "Em avaliação", com "Rejeitar" e "Seguir para a aprovação".
- **O realizado** não muda: só a PP cancelada sai da soma.
- **Auditoria:** `pedido_compra.rejeicao_desfeita`, com a data, o motivo da rejeição desfeita e o motivo de agora.

## No código

- Banco: `desfazer_rejeicao_pp(p_pp_id, p_motivo)`, `security definer`, EXECUTE só para `authenticated`. O gatilho `pp_registra_evento` grava `reenviada` na passagem rejeitada → em avaliação. A função troca esse evento por `rejeicao_desfeita` com o motivo, sem mexer no gatilho.
- Action: `desfazerRejeicaoPP` em `app/(app)/financeiro/contas-a-pagar/actions-desfazer-rejeicao.ts`.
- Tela: rodapé e pop-up em `pp-tela.tsx`. A lista (`pedidos-compra-list.tsx`) passa a dar à tela a versão recarregada da PP aberta (antes ela guardava a cópia do clique).
- Tipos e rótulos: `PPEventoTipo` (`lib/types.ts`), `eventos-da-pp.ts` e a linha do tempo de `ver-pp-drawer.tsx`.

## Fora desta decisão

- O desembolso rejeitado continua sem volta.
- O "Desfazer rejeição" só está na tela da PP. A lista de PPs não ganhou ícone.
