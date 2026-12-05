# 297 — Sábado e domingo valem como data-limite de envio da PP

**Data:** 2026-12-05
**Status:** aceita e implementada em 05/12/2026.
**Quem decidiu:** Tiago, em 05/12/2026: "Vamos modificar a regra, para que considere fins de semana também nesse contexto."
**Revê:** o item 2 da [157](157-prazo-de-envio-da-pp.md) (a data-limite que caía em fim de semana voltava para a sexta).

## O problema

Pela 157, a data-limite de envio é o dia 08 ou 20 do calendário menos 15 dias, e a que caía em sábado, domingo ou feriado nacional voltava ao dia útil anterior. A janela de 20/12/2026 (paga na segunda 21/12) tinha limite no sábado 05/12, que o sistema puxava para a sexta 04/12.

O calendário do financeiro diz 05/12, e a produção contava com o sábado. Em 05/12 o banco mostrava:
- 63 PPs com vencimento 21/12 enviadas em 04/12, sem recusa;
- a primeira recusa (`acao_negada`, `prazo_de_envio_encerrado`) em 05/12 às 12:44;
- 31 PPs geradas com vencimento 21/12 ainda não enviadas, fora as de verba.

## Decisão

1. **Sábado e domingo valem como data-limite.** O limite é o dia 08 ou 20 menos 15 dias, no próprio dia da semana em que cair, como no calendário do financeiro.
2. **Feriado nacional continua voltando um dia**, até um dia que não seja feriado. Esse dia pode ser sábado ou domingo. Até o fim de 2027 nenhuma data-limite cai em feriado nacional do cadastro.
3. **A quarta de exceções (172) não muda:** limite na sexta anterior, e na quinta se a sexta for feriado.
4. **A verba (291) e a prorrogação do 20/11 (245) não mudam.**
5. O limite continua inclusivo: no próprio sábado ou domingo ainda dá para enviar. No dia seguinte, não.

## O que muda nas datas

As datas-limite que caem em fim de semana até o fim de 2027:

| Janela | Paga em | Antes (157) | Agora |
|---|---|---|---|
| 20/12/2026 | seg 21/12 | sex 04/12 | **sáb 05/12** |
| 08/02/2027 | seg 08/02 | sex 22/01 | **dom 24/01** |
| 08/03/2027 | seg 08/03 | sex 19/02 | **dom 21/02** |
| 20/06/2027 | seg 21/06 | sex 04/06 | **sáb 05/06** |
| 08/08/2027 | seg 09/08 | sex 23/07 | **sáb 24/07** |
| 20/09/2027 | seg 20/09 | sex 03/09 | **dom 05/09** |
| 08/11/2027 | seg 08/11 | sex 22/10 | **dom 24/10** |
| 20/12/2027 | seg 20/12 | sex 03/12 | **dom 05/12** |

Na prática, a janela de 21/12/2026 volta a aceitar envio no próprio 05/12, e as PPs geradas com esse vencimento voltam a ter o "Enviar ao financeiro" até o fim do dia (horário de Brasília).

## Como fica no código

- `lib/calculos/janelas-pagamento.ts`: o `dataLimiteDeEnvio` só volta dia a dia enquanto a data é feriado nacional. O `ehDiaUtil` (sábado, domingo e feriado) fica só para a data-limite da quarta.
- Todas as travas passam por essa função (calendário do formulário, gerar PP, salvar a PP a emitir, "Atualizar vencimento" e envio ao financeiro), então a mudança vale na tela e no servidor ao mesmo tempo.
- `janelas-pagamento.test.ts`: as linhas do calendário com sábado e domingo, o 05/12 aberto e o 06/12 fechado, e o feriado que volta para o domingo.
- Sem migration.
