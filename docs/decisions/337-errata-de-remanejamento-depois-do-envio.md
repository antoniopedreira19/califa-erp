# 337 — Errata de remanejamento depois do envio para faturamento

**Data:** 2026-12-21
**Status:** aceita e implementada em 21/12/2026; o mensal entrou no mesmo dia ("Incluir o mensal").
**Quem decidiu:** Tiago, pelo protótipo "Editar planilha depois do envio"
(https://claude.ai/artifact/TuPrqQzVc7TjJt6YftyMh1, versão 3), aprovado com "Pode implementar".
**Revê:** [335](335-linha-vermelha-depois-do-envio.md) — no job de envio único, o "Editar planilha" do job enviado
deixa de ser só linha vermelha.
**Relaciona-se com:** [333](333-devolver-errata.md) (devolver errata) e a reprovação que desfaz a errata (decisão
338, de outra sessão, sincronizada em 21/12/2026).
**Migration:** nenhuma. A trava é da aplicação (`montarErrata`); o banco não confere o envio na errata.

> ⚠️ **Revista em 24/12/2026 ([359](359-fechar-saldo-e-save-na-edicao.md)).** O item 2 (o que ficava fechado) e as
> recusas do item 6 caíram: depois do envio a errata muda tudo, e a única condição é a dos três números iguais. No
> mensal, o mesmo por mês. Continuam fechados só os parâmetros do job e o mês que falta.

## O problema

Depois do envio para faturamento não havia errata nenhuma (27/08/2026: a errata mexe no faturamento, e a nota está
fechada). A 335 abriu só a linha vermelha. Faltava ajustar o que já estava na planilha sem mexer na nota: preencher
o planejado zerado e redistribuir o orçado entre as linhas.

## As regras

1. **A errata volta depois do envio, só nas linhas que já existem.** O planejado muda livre. O orçado só pode ser
   **remanejado**: **custo orçado, faturamento previsto e valor do job fecham iguais aos de antes, no centavo**.
   O Tiago escolheu exigir os três (21/12): em jobs com tipos de custo misturados, passar valor de uma linha B para
   uma C deixa o custo igual e muda a nota. Em 21/12, 43 dos 46 jobs abertos já enviados tinham um tipo só.
2. **Fechado nesse modo:** tipo de custo, nome da linha, "+ Novo item", cancelar linha, novo grupo, mover linha,
   parâmetros do job e mês que falta. O tipo não muda nem quando os números fecham iguais (A e F, por exemplo).
3. **A linha vermelha nova continua** como na 335: entra direto, sem errata, e sem AR.
4. **A errata segue o caminho de sempre:** o GP registra (o produtor deixa pronta), o job volta ao mural de abertura,
   e o financeiro registra a revisão ou devolve a errata (333). Até a revisão, as PPs das linhas alteradas esperam
   para ir ao financeiro (040 e 185). O faturamento enviado, as parcelas e a nota não mudam.
5. **Na tela:** a barra mostra os três números (custo orçado, faturamento previsto e valor do job) e só libera
   "Confirmar errata" com os três iguais; fora disso, diz quanto ficou acima ou abaixo. O pop-up diz que o
   faturamento enviado não muda.
6. **No servidor** (`montarErrata`, que vale também para a errata pronta): recusa organização e mês novo, item novo
   com orçado e cancelamento, troca de tipo, e qualquer diferença nos três números. As travas de sempre (PP acima do
   orçado, save, BV) continuam valendo.
7. **No mensal, a conta é por mês enviado** (ou faturado pelo financeiro). No mês enviado a errata só remaneja valores
   das linhas que já existem nele, com custo, faturamento e valor **do mês** iguais no centavo; passar valor de um mês
   para outro não fecha. Os meses ainda não enviados seguem com a errata de sempre, na mesma errata. Com todos os
   meses enviados, o "Editar planilha" abre já nesse modo (antes, pela 335, só linha vermelha). Mês novo, item novo
   com orçado, cancelamento e organização no mês enviado continuam recusados.
8. **Novo faturamento completo (revisão de 21/12/2026, confirmada pelo Tiago):** no job de envio único faturado pelo
   Novo faturamento (porta "financeiro", sem envio), quando a soma das notas emitidas, sem as canceladas, é **igual
   ou maior** que o faturamento previsto (`jobs.faturamento_previsto`, no centavo, sem tolerância), vale esta
   decisão, como depois do envio do GP; os textos dizem "Job já faturado por inteiro". Abaixo do previsto é
   faturamento parcial e continua a [279](279-nota-parcial-do-novo-faturamento-destrava-edicao-por-valor.md). A
   diferença de centavos se ajusta na planilha antes de faturar. Em 21/12, na produção: 88 jobs nessa situação, 59
   batendo no centavo, 21 abaixo e 8 acima (2 de centavos e 6 que parecem erro de lançamento: AMB-1002, AMB-1028,
   GOO-1008, AMB-1009, AMB-1015 e AMB-1052, a conferir).
9. **Para depois (pedido do Tiago, 21/12):** na caixa de entrada das erratas da Abertura de Job, um ícone que avise
   o financeiro de que o job da errata que muda valor já foi faturado parcialmente (caso da 279).

## Onde mora

- Servidor: `montarErrata` em `app/(app)/jobs/[jobId]/realizado/actions-errata.ts` (`depoisDoEnvio`; no mensal,
  `mesEnviadoDaLinha` e `mesesRemanejados`; mensagens `MENSAGEM_ERRATA_DEPOIS_DO_ENVIO_*`, `mensagemDoMesEnviado`,
  `mensagemDoRemanejamentoDoMes`).
- Tela: `page.tsx` (`novoFaturamentoCompleto`), `job-realizado-section.tsx` (`remanejarPeloEnvio`, `modoRemanejar`, `remanejarNoMesEnviado`,
  `motivoDoMesEnviado`), `errata-barra.tsx` (`motivoDoRemanejamento`), `job-item-realizado-table.tsx`
  (`remanejar`), `errata-barra.tsx` (`remanejamento`, `custoOrcado`), `errata-confirmar-dialog.tsx` (`depoisDoEnvio`).

## Conferido no Sandbox em 21/12/2026 (TES-1014/26, envio único, já faturado)

- GP Sandbox: o "Editar planilha" abre a errata restrita; sem "+ Novo item", "Cancelar" e "Novo grupo".
- Produtor de R$ 6.000,00 para R$ 5.900,00 sozinho: barra travada ("custo R$ 100,00 abaixo").
- Passagem de R$ 800,00 para R$ 700,00 e Produtor de R$ 6.000,00 para R$ 6.100,00: os três números iguais, errata
  registrada (custo R$ 6.920,00, faturamento e valor R$ 9.631,42 antes e depois), job no mural.
- Servidor chamado direto: custo que sobe, troca de tipo e cancelamento recusados com a mensagem da 337.
- Admin Sandbox registrou a revisão: o envio seguiu R$ 9.631,42, com as duas parcelas de R$ 4.815,71.
- Mensal com outubro enviado (TET-1002/26), pelo servidor: outubro → novembro, troca de tipo e cancelamento em
  outubro recusados com a mensagem do mês. Pela tela, como GP: Equipamentos de R$ 1.000,00 para R$ 900,00 travou
  ("custo do mês R$ 100,00 abaixo"); com Verba de produção de R$ 1.000,00 para R$ 1.100,00 a errata foi registrada,
  custo e faturamento iguais, e o envio de outubro seguiu R$ 29.734,52. Novembro continua com a errata normal.
- Mensal com todos os meses faturados pelo financeiro (TES-1035/26): o "Editar planilha" abre no remanejamento.
- Novo faturamento completo (TES-1029/26, notas R$ 71.455,20 = previsto): o "Editar planilha" abre no remanejamento
  com "Job já faturado por inteiro"; pelo servidor, custo que sobe e cancelamento são recusados com esse texto.
  Parcial (TES-1030/26, R$ 5.000,00 de R$ 8.350,94): errata normal, com "Novo item" e "Cancelar".
