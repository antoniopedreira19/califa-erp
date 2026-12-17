# 333 — O financeiro devolve a errata à produção, com motivo

**Data:** 2026-12-17
**Status:** aceita e implementada em 17/12/2026 (migration aplicada no mesmo dia).
**Quem decidiu:** Gustavo, pelo protótipo, com o OK do Tiago para a regra e para mexer nos arquivos da
frente dele.
**Protótipo:** https://claude.ai/artifact/94Cvrnc6vdpqLxtPGgar4u (v1)
**Relaciona-se com:** [030](030-errata-na-planilha-e-a-linha-vermelha.md) (a errata devolve o job ao mural),
[057](057-rejeicao-e-cancelamento-do-envio-a-abertura.md) (a rejeição da abertura),
[059](059-revisao-da-abertura-editavel-e-o-historico-das-fotos.md) (a revisão da abertura),
[099](099-aprovacao-de-save.md) (a recusa do save), [136](136-qualquer-gp-age-e-o-autor-fica-registrado.md)
(o nome de quem devolve), [159](159-errata-pronta-para-envio.md) (o produtor prepara, o GP envia),
[238](238-errata-e-pp-sem-trava-mutua-so-o-comite.md) (a errata não trava o envio de PP).
**Migration:** `20261217960001_devolver_errata.sql` (uma tabela e uma função; nada existente muda).

## O problema

A abertura do job pode ser rejeitada quantas vezes for preciso. A errata, nunca: na revisão o financeiro
só tem "Registrar revisão de abertura". Se ela vem errada, o pedido de correção sai por fora do sistema,
sem motivo registrado.

## A regra

| # | Situação | Como fica |
|---|---|---|
| 1 | Quem devolve | Financeiro e administrador |
| 2 | Quando | Job aberto com errata esperando revisão. Sem limite de vezes |
| 3 | Motivo | Obrigatório, de 10 a 500 caracteres |
| 4 | O que volta | A revisão inteira: com duas erratas pendentes, as duas, com um motivo só |
| 5 | Job e números | O job segue aberto, e os números da errata continuam valendo |
| 6 | Faturamento | Travado até a revisão ser registrada, como antes |
| 7 | Envio de PP | Liberado, como antes |
| 8 | Fila do financeiro | O job continua nela, com o selo "Devolvida, aguardando Produção" |
| 9 | Produção | Faixa no topo do job com o motivo, quem devolveu e quando |
| 10 | Correção | Uma errata nova, pelo caminho de sempre. Com ela, a marca sai e a linha mostra "Reenvio" |
| 11 | Registrar com a errata devolvida | Pode: encerra a devolução sem esperar a correção |
| 12 | Pedido de save | Fora: tem a recusa própria, e a errata de save não conta como correção |
| 13 | Histórico | Cada devolução fica no card de Erratas, na ordem em que aconteceu |

## Como o sistema sabe que está devolvida

A devolução guarda a última errata da revisão. Ela está **pendente** enquanto essa errata for a última a
revisar (fora as de save). Chegou outra, ou a revisão foi registrada, deixou de estar. Não há marca em
`jobs`, então nenhuma das funções que hoje encerram ou reabrem a revisão precisa mudar.

## Alternativa descartada

**Devolver desfazendo a errata.** O envio de PP fica liberado durante a revisão: uma PP pode ter saído
sobre o valor novo, e voltar a planilha deixaria o orçado abaixo dela.

## O nome de quem devolveu

A produção vê o nome, como na rejeição do envio para faturamento (295). Na abertura devolvida a 136 mostra
só "Devolvido pelo Financeiro", a pedido do Tiago. Ficou como no protótipo aprovado; trocar é só texto.

## Onde mora

| O quê | Arquivo |
|---|---|
| Tabela `jobs_erratas_devolucoes` e função `devolver_errata_do_job` | `supabase/migrations/20261217960001_devolver_errata.sql` |
| A regra (pendente, vez, o que dá para devolver), com testes | `lib/calculos/devolucao-da-errata.ts` |
| A leitura no job | `lib/data/devolucoes-da-errata.ts` |
| A leitura na fila e na revisão | `revisoesPendentes`, em `financeiro/abertura-de-job/dados.ts` |
| A ação e o pop-up | `financeiro/abertura-de-job/devolucao-actions.ts` e `devolver-errata-dialog.tsx` |
| A faixa da produção | `jobs/[jobId]/errata-devolvida-faixa.tsx` |
| Permissão | `jobs.devolver_errata` (administrador e financeiro) |

A escrita é só pela função: `authenticated` tem apenas SELECT na tabela, e `anon`, nada. É ela que audita
(`job.errata_devolvida`).

## Teste (17/12/2026, TET-1010/26, no Sandbox)

Pela tela, de ponta a ponta: o administrador devolveu a errata pela fila; o produtor viu a faixa e deixou
a correção pronta; o GP revisou e enviou, e a faixa saiu; a fila mostrou "Reenvio"; o administrador devolveu
pela 2ª vez, na tela de revisão, e registrou com a errata devolvida. A faixa saiu, o faturamento voltou e o
card de Erratas ficou com as duas devoluções.

Recusas conferidas chamando o banco direto: GP, produtor e sem login; motivo curto; job sem errata
pendente; INSERT direto na tabela. Não há usuário de teste com o papel Financeiro no Sandbox: a tela foi
testada com o administrador, e o papel, pela matriz e pela função.

Ficaram no TET-1010/26: a linha "Meta Ads" em R$ 1.150,00, uma errata, duas devoluções e a revisão nº 2.

## Fora desta decisão

- Aviso à produção fora da página do job (lista de Jobs, Home, notificação).
- O texto "o envio de PPs volta" na confirmação da revisão, desatualizado desde a 238.
