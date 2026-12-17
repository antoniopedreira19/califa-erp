# 326 — O título que fecha no centavo, o CNPJ pela raiz e a previsão que rola com o banco

**Data:** 2026-12-17
**Status:** aceita em 17/12/2026 e implementada. Em aberto: as ocorrências de recorrência na rolagem
(ver "Pendente").
**Quem decidiu:** Tiago, pelo protótipo "Título que fecha no centavo"
(https://claude.ai/artifact/Tv2KGLGUacEuXfY3nnhR55, quatro rodadas em 16 e 17/12/2026).
**Migration:** `20261217600001_previsao_rola_so_com_dia_sem_pendencia.sql`.

## O problema

A TED de R$ 70.000,46 do cliente entrou no BB California em 11/12/2026 e não achava o título da
NF 6446 (TNT-1001/26) para casar. O título não estava escondido por ser inadimplente. Havia três
causas juntas:

- **A previsão andou sozinha.** A rotina diária rolava a previsão do título vencido semana a semana,
  sem olhar o banco: em 11/12 ela era 14/12, e como a linha ainda não estava conciliada rolou para
  21/12. Ficou a 10 dias da data do banco, fora dos ± 7 dias do "Adicionar lançamento". O fluxo de
  caixa passou a contar de novo uma entrada que já estava no banco.
- **O motor só casa no dia** (decisão 254) e compara o CNPJ inteiro. A TED veio da matriz (0001) e a
  nota foi emitida para a filial (0002).
- **O a pagar não rolava nunca**: 209 parcelas de PP e 104 avulsos com previsão vencida e parada em
  17/12/2026.

## Decisão

1. **No "Adicionar lançamento", o título que fecha a linha no centavo aparece sempre no topo**, em
   "Fecha a conta", mesmo fora da janela de datas. O resto da lista continua na janela.
2. **A data da lista continua a previsão**: é por ela que a lista busca, agrupa e ordena. O
   vencimento não entra na coluna (o inadimplente é incerto, e um vencimento antigo não diz que o
   dinheiro vem antes).
3. **"inadimplente" (a receber) e "vencido" (a pagar) no lugar de "em aberto"**, no mesmo filtro,
   quando o título já estava vencido na data do banco (vencimento antes da data da linha). São as
   palavras do Contas a Receber e da planilha de títulos. Vale na lista, no título escolhido na linha
   e na sugestão do sistema.
4. **A distância não aparece na linha.** "10 dias depois" confundia: depois de quê? A explicação vai
   por extenso na dica do rótulo: a previsão e a distância até a data do banco, o vencimento e os
   dias de atraso, e por que o título aparece fora da janela.
5. **A dica só monta quando o mouse chega** (`TxtPassivo`, docs/PERFORMANCE.md, caso 17). Abrir a
   lista não monta nenhuma dica nova. Na linha do banco, o rótulo do título escolhido usa o `title`
   nativo, sem componente.
6. **O motor compara o CNPJ pela raiz**: os 8 primeiros caracteres, iguais na matriz e nas filiais.
   Vale para os pontos do passo 3 e para os filtros dos passos 4b e 5b. O CPF continua inteiro.
7. **CNPJ alfanumérico** (desde julho de 2026): o histórico é lido com letras nas 12 primeiras
   posições, e só vale com o dígito verificador certo (a regra da Receita: cada caractere vale o
   código ASCII menos 48), para um código qualquer do banco não passar por CNPJ.
8. **Passo 6 do motor: o título de outra data pelo CNPJ.** A linha que nada casou procura, em
   qualquer data, o título em aberto com o valor exato e o CNPJ do histórico da mesma empresa. Fica
   sempre como sugestão a conferir (confiança média): nunca entre as prontas, nunca concilia
   sozinho. Sem CNPJ no histórico, nada muda. Entre vários, o de data mais perto, com o empate à
   vista.
9. **A previsão só rola com o dia dela sem pendência no banco**, nos dois lados (a receber, parcelas
   de PP, parcelas de desembolso e avulsos). O dia está sem pendência quando o extrato o cobre por
   inteiro e não sobrou linha do banco pendente até ele (a mesma conta do fechamento da
   conciliação). As contas que contam: a conta prevista do título, quando ele tem; senão, todas as
   contas da empresa que já receberam extrato. Rola do jeito de sempre: o mesmo dia da semana, até
   hoje ou depois. Nada volta para trás.
10. **Fora da rolagem**: o que vai para a fatura do cartão, a fatura do cartão, o estorno de verba,
    as guias de imposto e as ocorrências de recorrência (item pendente).

## Pendente

- **Ocorrência de recorrência (custo fixo) vencida rola?** Em 17/12/2026 eram 76 ocorrências de 08/11
  a 08/12 (R$ 186 mil) sem pagamento em dias já conciliados. Rolar somaria cada uma à ocorrência do
  mês seguinte no fluxo de caixa; a ocorrência passada sem pagamento parece mais sobra ou erro de
  lançamento do que atraso. Ficaram fora até o Tiago decidir.

## Na primeira rodada (18/12/2026, 03:00)

Pela simulação de 17/12 na produção: 23 parcelas de PP e 1 recebimento avulso rolam. Nenhum título a
receber (os vencidos já tinham rolado pela regra antiga). As contas estavam sem pendência até 06/12
(BB California), 08/12 (California Santander), 10/12 (Santander GoCrazy) e 31/10 (Santander Hitlab).
