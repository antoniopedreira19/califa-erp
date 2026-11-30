# 289 — A previsão paga pela PP antes do valor

**Data:** 2026-11-30
**Status:** aceita e implementada em 30/11/2026 (aplicada na produção, conferida em leitura).
**Quem decidiu:** Tiago, na revisão da conciliação das 3 contas contra a planilha de
29/11 ("Sim, quero que siga", em resposta a "corrigir a regra (b), refazer as
ligações, Cortina e PHC").
**Revê:** a regra (b) de `_historico_previsoes_pagas` ([270](270-baixa-antes-do-inicio-da-conta.md),
revisões de 23/11, e [276](276-nf-presa-ao-job-da-planilha.md)).
**Relaciona-se com:** [281](281-ligacao-mista-na-conciliacao.md) (o par da baixa com a
linha que cita a PP, na ligação mista).

## O problema

A regra (b) dá a linha da planilha como paga quando há, na mesma conta e no mesmo
dia, uma linha do banco conciliada só com lançamentos do sistema (ou uma baixa
dela) de mesmo valor, uma a uma, na ordem da planilha. Ela não olha a PP. Num dia
de muitos pagamentos de mesmo valor, a linha de uma PP casa com a baixa de outra:
de 09 a 27/11, na California Santander, foram 108 pares em que a planilha e a
baixa citam PPs diferentes.

Quando as duas linhas acabam pagas, nada muda. Quando não, uma linha fica de fora
do realizado e outra entra no lugar. Exemplo: o boleto de 23/11 (−R$ 10.700,00,
PP-01178/79/80/81 da Hells Brindes) deixava paga a linha "PP01412" de 10.700 da
Cortina e soltas as 4 linhas da Hells. O total é o mesmo; o job e o trimestre não.

## A decisão

1. **Primeiro, pela PP.**
   - A linha inteira: a linha do banco conciliada só com lançamentos e a linha da
     planilha de mesma conta, dia e valor que cita uma das PPs pagas por ela (o PIX
     de várias PPs lançado numa linha só na planilha).
   - Baixa a baixa: a baixa de PP já conciliada com o banco, de qualquer linha (a
     mista e a que já tem outro par também), e a linha da planilha da mesma conta,
     do valor da baixa, que cita a PP, a até 31 dias da linha do banco; a mais
     próxima, uma a uma.
2. **Depois, pelo valor, como antes**, com o que sobrou dos dois lados.
3. **Sem trava de "PP diferente" no valor.** A planilha às vezes erra o código
   (PP-00735 no lugar da PP-00737, em 03/11; "PP01208" no lugar da PP-01028, em
   11/11); a trava deixaria essas linhas contando duas vezes.
4. "PP do sistema" é o número de uma PP do tenant que não está cancelada nem
   rejeitada. Nada é gravado: a regra é lida na hora.

## Efeito (produção, 30/11, antes de refazer as ligações)

- 701 linhas pagas, eram 694. Entram R$ 39.194,00 (PPs pagas com a linha delas e
  as 4 da Hells); saem R$ 36.694,00 — linhas que estavam pagas pela baixa de outra
  pessoa e cujo PIX está pendente ou ligado a outra linha na conciliação (a maioria
  volta com a conciliação refeita pelo fornecedor).
- O "Com previsões" do DRE e do regional não muda: ele conta toda previsão. O 3T
  fechado (California 2.944.073,96) fica igual.
- Mudam o realizado (DRE e regional sem previsões), a rentabilidade dos jobs e o
  fluxo de caixa.
- Tempo da função: 2,5 s (era 2,4 s).

## Migration

`20261130970001_previsao_paga_pela_pp_antes_do_valor.sql` — só troca o corpo da
função (mesma assinatura, mesmas permissões).
