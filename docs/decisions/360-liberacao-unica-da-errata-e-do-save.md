# 360 — Uma liberação só para a errata e o save do mesmo job

**Data:** 2026-12-24
**Status:** aceita em 24/12/2026; implementada e conferida no Sandbox no mesmo dia.
**Quem decidiu:** Tiago, por voz e pelo protótipo com três versões. Escolheu "Nas duas faixas".
**Revê:** [359](359-fechar-saldo-e-save-na-edicao.md) (regra 5, das duas aprovações, e a limitação do "Voltam ao que
eram") e [099](099-aprovacao-de-save.md) (o save de job aberto tinha sempre a própria revisão).
**Relaciona-se com:** [325](325-save-em-lote.md) (save em lote), [333](333-devolver-errata.md) e
[338](338-devolver-errata-desfazendo.md) (devolver a errata).
**Migration:** `20261224700001_liberacao_unica_errata_e_save`. Aditiva: só funções novas.

## O problema

Desde a 359 a errata e o save saem juntos da produção, mas o financeiro aprovava cada um por vez, com uma revisão da
abertura para cada. E devolver a errata com "Voltam ao que eram" era recusado quando ela tinha save em aberto.

## As regras

1. **O job fica nas duas faixas** da Abertura de Job, Erratas e Saves. Cada linha avisa que o outro existe ("+ 1 save ·
   R$ X", "+ errata"), e as duas abrem a mesma conferência.
2. **Uma revisão aprova tudo.** O bloco "Saves deste job" traz uma caixa para o save gerado e outra para o consumido,
   marcadas. A revisão termina em "Aprovar errata e save": os saves são aprovados e a revisão é registrada.
3. **Dá para deixar o save de fora.** Desmarcado, os números da revisão são os de antes do save, o botão vira "Aprovar
   só a errata" e o save continua aguardando na faixa Saves. Marcar e desmarcar não perde o que já foi preenchido.
4. **Devolver a errata devolve o save**, nos dois modos. O pedido é cancelado, a linha volta ao que era antes dele
   (inclusive a dividida pelo save em parte) e a produção o define de novo na correção. A tela avisa antes de confirmar,
   e a faixa da errata devolvida, na página do job, diz quais saves foram cancelados.
5. **Só volta com a errata o save pedido com o job aberto.** O que veio da abertura do job não nasceu com ela: entra na
   aprovação conjunta, mas continua aguardando se a errata for devolvida.
6. **Job só com save não muda:** pop-up "Aprovar save", com recusa. Errata já devolvida, à espera da correção, também
   não junta.
7. **A edição da planilha pelo financeiro** não aprova save: registra a alteração e a revisão, e o save continua
   aguardando.

## Os números com save

Cada pedido grava o próprio efeito sobre os números sem os outros pedidos, e a errata seguinte parte dos números sem
ele. Então o "depois" não é o da última errata: é a **soma dos efeitos** (`numerosDaRevisao`), sem os saves cancelados.
O pop-up "Aprovar save" e a faixa da revisão mostravam o valor do job do dia do envio; agora mostram o de hoje e como
ele fica com o save (`sobreOJobDeHoje`).

## Onde mora

- Regras puras: `abertura-de-job/liberacao-unica.ts` (`npm run test:liberacao-unica`) e
  `lib/calculos/desfazer-errata-com-saves.ts` (`npm run test:desfazer-errata-com-saves`).
- Servidor: `abertura-de-job/saves-da-visita.ts`, `aprovacao-save.ts`, `actions.ts` e `devolucao-actions.ts`.
- Tela: `fila-list.tsx`, `resumo-errata-dialog.tsx`, `devolver-errata-dialog.tsx`, `[jobId]/abertura-form.tsx` e
  `[jobId]/historico-abertura.tsx`. O link guarda a escolha das caixas: `?aprovarSave=nao|gera|consome`.
- Página do job: `devolucoesDoJob` devolve `savesCancelados`. O cancelamento e a devolução saem na mesma transação, com
  o mesmo horário, e é assim que se reconhecem.
- Banco: `aprovar_saves_do_job` (vários envios numa transação) e `devolver_errata_e_saves` (cancela os saves e devolve
  a errata, tudo ou nada).

## Limitação conhecida

A aprovação dos saves e o registro da revisão são duas gravações seguidas, como já eram na 099. Aprovar um save
sozinho enquanto a errata do job está devolvida e sem correção encerra a revisão; já era assim, e fica para depois.

## Conferido no Sandbox em 24/12/2026

- TES-1045/26: aprovar só a errata; aprovar a errata com save gerado e consumido; devolver com "Continuam valendo" e com
  "Voltam ao que eram", inclusive com linha dividida por save em parte.
- TET-1002/26 (mensal): erratas e save aprovados juntos.
- TES-1048/26 (em faturamento): errata de remanejamento e save antigo aprovados juntos.
- TES-1008/26: edição pelo financeiro com save esperando; save sozinho recusado; errata depois do save.
