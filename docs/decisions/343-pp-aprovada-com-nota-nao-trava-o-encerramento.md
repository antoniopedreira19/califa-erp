# 343 — A PP aprovada com nota não trava o encerramento do job

**Data:** 2026-12-21
**Status:** aceita e implementada em 21/12/2026.
**Quem decidiu:** Gustavo, a partir de um job real com o pagamento já programado e o envio para
encerramento travado só pela falta da baixa.
**Revê:** a regra do time de 13/08/2026 ("job não encerra com PP em aberto") e
[083](083-a-pp-aprovada-que-nao-segue-volta-para-a-producao.md), na parte da PP aprovada.
**Relaciona-se com:** [105](105-servico-interno-e-job-sem-faturamento.md) (a régua única dos impedimentos),
[259](259-pagamentos-atrasados-em-job-encerrado.md) (PP paga em job encerrado) e
[273](273-midia-off-pp-do-repasse-e-encerramento.md) (o repasse da Mídia Off só libera pago — mantido).
**Migration:** nenhuma.

## O pedido

O job só encerrava com todas as PPs pagas. A PP aprovada, com a nota anexada e o pagamento agendado,
segurava o encerramento até o financeiro dar baixa. O pedido: liberar o encerramento quando a PP já tem
a nota, como uma prestação de contas.

## A regra

| # | PP | Trava o encerramento? |
|---|---|---|
| 1 | Aprovada **com nota** | **Não.** Segue a pagar no Contas a Pagar depois do encerramento |
| 2 | Aprovada sem nota | Sim, com a frase "PP aprovada sem nota" |
| 3 | Em avaliação (com ou sem nota) | Sim. Se o financeiro a reprovasse depois, ela ficaria rejeitada num job congelado, sem caminho para a produção cancelar |
| 4 | Gerada (com ou sem nota) | Sim. É rascunho, e o job encerrado não deixa enviar |
| 5 | Rejeitada | Sim. É pendência da produção (cancelar e refazer) |
| 6 | Paga ou cancelada | Não (como antes) |
| 7 | Job sem PP | Não muda |
| 8 | **Mídia Off: PP do repasse** aprovada, com ou sem nota | **Sim, até a baixa**, como hoje ("1 PP em aberto") |

**A exceção da Mídia Off (regra 8).** Na 273 o Tiago aprovou que o job de Mídia Off só encerra com a PP do
repasse paga, e esta decisão não revê isso. Vale para a PP de linha com repasse (`linhaComRepasse`: o
A · Repasse e o B das plataformas) em job de modelo `midia_off`. As outras PPs do job de mídia (a produção do
spot, por exemplo) seguem as regras 1 a 6, e o A · Repasse do job comum também. O rodapé da mídia liberada
continua "PPs do repasse pagas". Se o Tiago quiser liberar também o repasse, basta tirar a exceção; o
protótipo mostra as duas saídas ("Job: Mídia Off, campanha terminada"). Riscos de liberar: o repasse é o
maior custo do job; a PP aprovada que o financeiro reprova depois do encerramento fica rejeitada num job
congelado (vale também para o job comum: só a liberação de pagamentos atrasados, 259, destrava); e o BV do
veículo segue travando até recebido. No dia, nenhum job de Mídia Off aberto tinha repasse aprovado com nota.

**O que vale como nota:** qualquer anexo de `DOCUMENTO_TIPOS_FISCAIS`: nota fiscal, recibo, fatura ou apólice
(decisões 161, 178 e 284). "Por ora": pode estreitar depois.

As outras travas não mudam: verba sem prestação aprovada (081), PP sem NF da Mídia System (216), PP a emitir,
BV, itens sem marcação, saves e revisão da abertura.

**Textos com PP a pagar** (protótipo "Encerramento com PP aprovada e nota",
https://claude.ai/artifact/WpCNCz5qPwNXhHqYMpdZDZ, variante "Citar a PP a pagar"):

| Onde | Antes | Com PP aprovada com nota a pagar |
|---|---|---|
| Rodapé, job liberado | "Nenhuma PP em aberto, nenhum BV a receber, todos os itens marcados." | "1 PP aprovada com nota segue a pagar (PP-…), nenhum BV a receber, todos os itens marcados." |
| Rodapé do pop-up de envio | "O resultado usa o custo realizado: todas as PPs pagas e todos os BVs recebidos." | "O resultado usa o custo realizado: as PPs pagas, a aprovada com nota ainda a pagar (PP-…) e os BVs recebidos." |
| Rodapé, job travado | "1 PP em aberto (PP-…)" para toda PP sem baixa | A aprovada sem nota ganha a frase própria: "1 PP aprovada sem nota (PP-…)" |

Sem PP a pagar, os textos ficam como eram.

**Auditoria:** o `job.encerrado` grava `pps_a_pagar_com_nota`, com os códigos das PPs que ficaram a pagar.

## Onde mora

- `travaDaPPNoEncerramento` (`"em_aberto"`, `"sem_nota"` ou `null`), `ppTravaEncerramento`, `ppTemNota` e
  `frasesDasPPsQueTravam` em `lib/types.ts`, com testes em `lib/travas-do-encerramento.test.ts`. O
  `repasseDaMidiaOff` é argumento obrigatório.
- `impedimentosDosJobs` (`lib/data/impedimentos-encerramento.ts`) lê os anexos fiscais das PPs em aberto, a
  linha de cada PP e o modelo do orçamento do job. Alimenta o envio para encerramento, o card da home e o
  filtro "prontos pra encerrar". Leitura que falha, ou PP sem linha em job de mídia, trava a mais.
- A cópia da página do job (`carregar-detalhe.ts`) usa a mesma função e monta `ppsAPagarComNota`
  (obrigatório no `FechamentoDoJob`); cada item de `ppsEmAberto` diz `semNota`. As frases das PPs que travam
  saem de `frasesDasPPsQueTravam`, na action, no rodapé e no pop-up.

## O que não muda

Contas a Pagar, conciliação, DRE e margem do job: a PP continua `aprovada` até a baixa, e o pagamento de PP
em job encerrado já existia (259). O realizado do item conta toda PP não cancelada, como antes.

## Impacto no dia da decisão

Produção, jobs abertos: 141 com PP em aberto; 30 deles deixam de ter a trava de PP (podem seguir travados
por outro motivo).
