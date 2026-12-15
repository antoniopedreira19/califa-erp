# 317 — Previsto x Realizado

**Data:** 2026-12-15
**Status:** aceita em 15/12/2026; em implementação, em três entregas (no fim).
**Quem decidiu:** Gustavo, pelo protótipo "Previsto x Realizado", versão 4
(https://claude.ai/artifact/GtzNzGFLL2sQnaFPmuaZ4p), que aprovou em 15/12/2026.
**Relaciona-se com:** [304](304-plano-de-contas-novo-ao-lado-do-atual.md) (o plano novo e os
projetos proprietários), [315](315-resumo-no-topo-da-central-financeira.md) (o vencimento e o
cliente em atraso), [309](309-juros-da-baixa-no-centro-do-titulo.md) (os juros),
[230](230-mutuo-entre-empresas.md) (o mútuo), [211](211-importacao-do-historico-da-planilha-financeira.md)
e [270](270-baixa-antes-do-inicio-da-conta.md) (a planilha histórica e as baixas ligadas a ela).

## O que é

Um relatório (`/relatorios/previsto-realizado`, administrador e financeiro) que compara o
orçamento de cada categoria do plano novo com o que entrou, saiu e ainda vence. A referência
foi o Omie. Regime de caixa: a competência fica na DRE.

## As regras

1. **Previsto:** digitado na categoria final, por mês, com ou sem empresa e regional. Grupo e
   natureza são somas.
2. **Realizado:** o dinheiro que passou, pela data da baixa. Retenção fica fora (sai depois,
   na guia); juros entram na categoria do título; desconto não vira receita.
3. **Realizar:** o saldo em aberto, pelo vencimento atual: a pagar, a data repactuada; a
   receber, a previsão. O vencido de mês anterior conta no mês corrente.
4. **Cliente em atraso só avisa:** não soma no Realizar nem no acumulado. O que nós devemos
   soma, mesmo atrasado.
5. **"Com previsões"**, desligado por padrão, soma ao Realizar o que ainda não tem título.
6. **Diferença** = (Realizado + Realizar) − Previsto, em R$ e em %. Azul ajuda o caixa,
   vermelho prejudica.
7. **Fora:** transferências, PIX devolvido, mútuo interno (mesmo filtrando uma empresa) e o
   que não passa pelo caixa (benefícios fiscais, depreciação).
8. **Sem categoria** aparece numa linha de alerta e soma no resultado.
9. **Versões:** Original e revisões. Só a última pode estar aberta; a revisão nasce como cópia
   e fecha a anterior.
10. **Projetos proprietários** em linhas próprias no faturamento e no custo.
11. **A planilha histórica conta** como realizado, e a baixa ligada a uma linha dela que já
    entrou na soma fica de fora, para o mesmo dinheiro não contar duas vezes.
12. **Não há orçamento por job** aqui: o job já tem o dele.

## Banco

- `20261215990001_plano_novo_natureza.sql`: `plano_novo_subtipos.natureza`.
- `20261215990002_orcamento_financeiro.sql`: `orcamento_financeiro_versoes`, `_valores` e
  `_justificativas`. Leitura por RLS para administrador e financeiro; a escrita é só pelas
  funções `orcamento_financeiro_criar_versao`, `_fechar_versao`, `_gravar` e `_justificar`,
  auditadas.
- `20261215990003_previsto_realizado_leitura.sql`: `_previsto_realizado_itens` (uma linha por
  pedaço de dinheiro, com a categoria nova), `previsto_realizado_do_ano` (a grade) e
  `previsto_realizado_titulos` (o painel). As duas últimas leem a primeira: é o que faz o painel
  somar o número clicado. Regra de soma nova entra nela.

## Entregas

1. ✅ O banco do orçamento (15/12/2026). Testado no Sandbox com os logins de administrador e GP:
   gravação, revisão e justificativa, e as recusas (GP, versão fechada, mês de outro ano,
   categoria sem caixa, regional de outra empresa, escrita direta na tabela).
2. ✅ A leitura (15/12/2026): a consulta, a tela, os filtros e o painel dos títulos. Conferida no
   Sandbox: os 66 números clicáveis do mês batem com o painel, e o GP é barrado.
   Falta "Com previsões", que vem em migration própria.
3. A edição: digitar, justificar, copiar mês, reajustar, importar planilha e revisar.

## De onde sai a categoria

Na ordem: a regra (PP e custo de job em 04.001; nota de job pelo serviço do job; projeto
proprietário em 01.008 e 04.003), o de-para da planilha por Grupo + Cod, e o de-para do plano
atual quando ele tem um destino só. O que sobra fica no tipo, em "A classificar". Em 2026 é
pouco na receita (R$ 52 mil de R$ 163 milhões) e tudo em Impostos sobre o faturamento (R$ 11,4
milhões), porque a planilha não diz qual é o imposto (decisão 304).

Projeto proprietário é o job da planilha marcado COPA ou CMH, e o job do sistema ligado a ele.

## A conferência contra o extrato (15/12/2026)

- **Novembro fecha.** A baixa ligada a uma previsão já conciliada conta junto com ela: cada uma é
  uma parte da mesma linha do banco. Só a ligada ao período ou à cauda fica de fora.
- **Outubro sobra R$ 25 mil** (0,1%), de baixas de PP sem ligação com a planilha: PP-00774,
  PP-00228 e PP-01762 (R$ 17.729,09) têm linha igual na cauda e contam duas vezes; PP-00583 a
  PP-00588 (R$ 5.100,00, 01/10) não têm linha no extrato nem na planilha; R$ 2.300,00 de 28/10 sem
  causa achada. Nada foi corrigido: é dado para o Tiago ver.
- Crédito de imposto e devolução entram como redução da despesa, não como receita.
- As linhas "estorno" da planilha ficam fora, como na DRE.

## ⚠️ **Ajustes na implementação (2026-12-15).**

- "Só com movimento" olha todas as colunas da tela, inclusive o acumulado: no protótipo olhava só
  o mês, e o total do acumulado aparecia sem as partes.
- No painel, a nota em atraso mostra o vencimento, e não a previsão, que rola sozinha.
- O valor do grupo todo (sem empresa) só aparece sem filtro: não há rateio do grupo entre empresas.

## Em aberto

- A marca de projeto proprietário nos jobs do sistema (decisão 304).
- Descontar a retenção prevista na nota do Realizar a receber.
- Separar a data combinada com o cliente em atraso da previsão que rola sozinha.
