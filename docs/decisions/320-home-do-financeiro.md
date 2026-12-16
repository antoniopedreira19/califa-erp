# 320 — A Home do Financeiro e do administrador

**Data:** 2026-12-16
**Status:** aceita e implementada em 16/12/2026, primeiro no Financeiro e, no mesmo dia, no
administrador.
**Quem decidiu:** Gustavo, pelo protótipo "Home do Financeiro"
(https://claude.ai/artifact/8nJPM8NPinS8L7H1tMcCx3, três rodadas) e pelo "Home do Admin"
(https://claude.ai/artifact/WaK7WpwtZ6LAnvoaxACeiv). A do administrador, alinhada com o Antonio,
segundo o Gustavo.
**Relaciona-se com:** [315](315-resumo-no-topo-da-central-financeira.md) (o Resumo da Central),
[313](313-aprovar-e-reverter-pps-em-lote.md) (PPs em lote),
[105](105-servico-interno-e-job-sem-faturamento.md) (os cards da Home).
**Migration:** nenhuma.

## O que é

A Home dos papéis `financeiro` e `administrador` deixou de ser só contagens. As dos outros papéis
não mudaram.

1. **Precisa de você:** contas a pagar e a receber vencidas, com o valor em atraso; PPs em
   avaliação, com quantas podem ir em lote e quantas são urgentes; jobs aguardando abertura.
   Desembolsos e faturas de cartão viram etiquetas ao lado do título, só quando há.
2. **Caixa e conciliação:** saldo, saldo previsto em 10 dias, previsto a pagar e a receber no
   mês, extrato a conciliar.
3. **Operação no mês:** já faturado × aguardando nota, jobs em andamento, impostos a pagar.
4. **Próximos dias** (a pagar ou a receber, um dia por linha) e **atalhos**.

O administrador vê a mesma tela com dois cards a mais em "Precisa de você", que ele já tinha:
**jobs pendentes de envio para faturamento** (105), agora com o valor previsto, e **orçamentos
parados** há mais de 15 dias.

## As regras

1. **Atrasos, saldo previsto, mês e próximos dias são os do Resumo da Central** (315), com as
   mesmas regras. O card e a lista que ele abre somam igual.
2. **"Previsto no mês" é o que falta, dos títulos em aberto, pela previsão**, e diz quanto já
   está em atraso: a previsão do recebimento vencido rola, e sem o aviso ele pareceria dinheiro
   certo. O título a pagar vencido em outro mês fica no card de vencidas, não no do mês.
3. **Card zerado não some:** mostra o zero com um visto verde. Antes ele desaparecia.
4. **Se uma leitura falha, o painel inteiro avisa.** Um card zerado por erro diria "Nada vencido".
5. **"Podem ir em lote"** desconta o cartão corporativo e o pagamento fora do cadastro. A nota com
   dado faltando só aparece na confirmação do lote: ler centenas de PPs com anexos só para contar
   pesaria. Por isso o número pode ficar um pouco acima do que o lote aceita.
6. **Extrato a conciliar** é o selo da Conciliação, somado nas contas ativas: sem as linhas de
   antes do início da conta (211) nem as ignoradas.
7. **A saudação é "Olá" para todos.** O gênero do cadastro foi pedido para a diversidade, com a
   promessa de que só o RH e o administrador o veem.

## O que mudou de valor

A Home antiga somava em "Previsto a receber" os títulos **cancelados**: em 16/12/2026, 26 títulos
e R$ 2.093.496,38 a mais na produção. E somava a devolução de verba ao "Previsto a pagar", em vez
de abater. A nova não faz nem um nem outro.

## Em aberto

**O card "Orçamentos parados" e a lista que ele abre contam coisas diferentes**, desde antes desta
entrega. O card conta os orçamentos em revisão ou enviados ao cliente; `/orcamentos?filtro=parados`
mostra os projetos com orçamento em rascunho ou em revisão. Em 16/12/2026, na produção: 7 no card,
27 orçamentos na lista (20 em rascunho).

## Fora desta entrega

- **Suprimentos:** o módulo não existe.
- **Faturamento por unidade (Core × Projetos proprietários):** não há marca de projeto
  proprietário no projeto, no job nem na nota (304).
- **Busca geral e seletor de mês.**

## Onde está

- `app/(app)/home/_financeiro/`: `home-do-painel.tsx` (a tela dos dois papéis), `carregar.ts`,
  `painel.tsx` e `proximos-dias.tsx`. `home-financeiro.tsx` e `home-admin.tsx` só dizem se os avisos
  da operação entram.
- `lib/financeiro/resumo.ts`: `quantidadeEmAtraso` e `mes`, com testes.
