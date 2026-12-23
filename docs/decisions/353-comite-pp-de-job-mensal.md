# 353 — PP de job mensal aberta pelo Comitê: o mês do item e a barra sempre inteira

**Data:** 2026-12-23
**Status:** aceita e implementada em 23/12/2026.
**Quem decidiu:** Gustavo, pelo protótipo "Aprovações: PP de job mensal aberta pelo Comitê" (22/12/2026).
**Protótipo:** https://claude.ai/artifact/8TKtgxzgR2fWaNUdYHWEdr
**Refina:** 223 (Comitê de Aprovações) e 242 (as PPs a emitir no Comitê).

## O problema

Em 21 e 22/12/2026 uma administradora do Comitê devolveu seis PPs com o comentário "Não aparece a PP para mim" (ANI-1008/26,
ANI-1011/26 e PAT-1001/26). Todas eram de job mensal de três meses (out a dez) com o item da PP em dezembro.
As PPs de job de um mês só foram aprovadas no mesmo minuto.

A planilha que a caixa do Comitê abre no pop-up tinha três falhas, só no modelo mensal:

1. Sem `?mes=`, a planilha abre no Total, e o Total só abre o primeiro mês. O item de dezembro ficava fora
   da tela.
2. Cada mês é uma tabela, e a barra de decisão mora dentro da tabela do mês aberto. Ela procurava o item da
   PP só nos grupos daquela tabela: não achava, mostrava o item como "—", o orçado como R$ 0,00, e o
   "Abrir PP" não abria nada (a consulta só monta com o item). Só sobravam Devolver e Aprovar.
3. A régua de meses navega para `hrefPlanilha&mes=…`, e o `hrefPlanilha` não levava `comite=`. Trocar de mês
   dentro do pop-up tirava a barra de decisão.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Mês de abertura | Aberta pelo Comitê sem `?mes=`, a planilha de job mensal abre no **mês do item da PP**. Com `?mes=` na URL, vale o da URL. |
| D2 | Onde a barra procura o item | No **job inteiro**, não só nos grupos da tabela onde a barra está. Item, orçado e a consulta da PP aparecem certos em qualquer mês e no Total. |
| D3 | Uma barra só | No mensal a barra vai para **uma** tabela: a do mês aberto; no Total, a do primeiro mês. Com vários meses abertos no Total, continua uma barra. |
| D4 | Régua de meses | Aberta pelo Comitê, a régua mantém `comite=` (e `embutido=1`) no link. Trocar de mês não tira a barra. |
| D5 | Fora do Comitê | Nada muda: o job aberto pela tela de Jobs abre no Total, sem barra, como antes. Nenhum visual novo. |

## Implementação

- `app/(app)/jobs/[jobId]/realizado/job-realizado-section.tsx`: `mesDoComite` (o mês do grupo do item da
  PP em decisão) entra como reserva do `mesPedido`; a barra (`emDecisaoPP`) vai só para a tabela do mês
  aberto ou, no Total, a do primeiro mês; a lista do job inteiro segue em `itensDoComite`.
- `app/(app)/jobs/[jobId]/realizado/job-item-realizado-table.tsx`: prop `itensDoComite` — a barra procura o
  item nela; sem ela (planilha do financeiro), nos grupos da tabela, como antes.
- `app/(app)/jobs/[jobId]/page.tsx`: `hrefPlanilha` leva `&comite=<pedido>&embutido=1` quando a página foi
  aberta por um pedido válido do Comitê.
- Sem banco, sem migration.

## Conferência

Sandbox, TES-1002/26 (Always On, out a dez): PP de R$ 15.000,00 no "Item 1" de dezembro (orçado
R$ 12.000,00), enviada pelo GP e aberta pelo admin na caixa. Abriu em Dezembro com a linha destacada; a barra
mostrou "Item 1" e R$ 3.000,00 acima; a PP abriu completa em Dezembro e no Total; com os três meses abertos,
uma barra só; trocar de mês manteve a barra; Devolver gravou e a caixa atualizou. O job aberto fora do Comitê
abriu no Total, sem barra.

## Depois do conserto

As seis PPs devolvidas em 21 e 22/12 precisam ser reenviadas por quem as enviou. A PP do ANI-1013/26 que
estava pendente (enviada em 22/12) passa a aparecer completa.
