# 346 — A nota com vários jobs na fila do financeiro, e devolver escolhendo os jobs

**Data:** 2026-12-22
**Status:** aceita e implementada em 22/12/2026.
**Quem decidiu:** Tiago, pelo protótipo "Nota com vários jobs na fila" (v1 a v4, 22/12/2026): a 2ª versão.
**Protótipo:** https://claude.ai/artifact/Fd2cLx1y7TQENjJdvDaLpa (v4)
**Revê:** [188](188-envio-em-lote-para-faturamento.md) §4a (a linha do lote na fila) e [295](295-rejeitar-envio-para-faturamento.md) D4/D6 (o Devolver na linha do lote).
**Relaciona-se com:** [345](345-faturar-do-envio-com-outros-jobs.md) (três pontinhos e "Devolver").

## O problema

A nota do envio em lote aparecia como "3 jobs", com o selo Lote e os nomes dos jobs emendados. O Devolver da linha levava só um dos jobs, o primeiro que o banco lesse, e mostrava o valor da nota inteira. A busca por um job de dentro da nota recortava a linha: o Faturar abria sem os outros jobs.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Uma linha por nota | A linha da fila é uma NF a emitir, e a do lote continua sendo **uma só**. Um job por linha faria parecer que são várias notas e, no Fee de 18 notas e 4 jobs que originou o lote, daria 72 linhas. |
| D2 | Expande como as listas de Jobs | A seta à esquerda que gira, o fundo de grupo, os códigos em cima (até dois, "+1" para os demais), **"Nota com 3 jobs"** embaixo e a árvore dos jobs. Sai o selo Lote. Só a seta expande: clicar na linha, ou em um job dela, abre o Faturar da nota inteira. A coluna da seta só existe quando há nota assim na lista; com duas ou mais, "Expandir notas" abre todas. |
| D3 | A linha de cada job | O valor dele nesta nota, a Planilha (só para ver) e os três pontinhos próprios. Diz quando o job também está em outra nota e quando o envio dele já tem nota emitida. |
| D4 | Devolver | Na linha da nota, o diálogo lista os jobs, todos marcados, com o valor do envio inteiro; desmarca-se o que está certo. O envio volta inteiro, com as outras notas dele, e o diálogo avisa. O que o banco recusa aparece apagado. O motivo é um só. Na linha de um job, e no Faturar, devolve só aquele. |
| D5 | Todos ou nenhum | Os marcados voltam numa transação só. |
| D6 | Busca | Acha a nota, não o pedaço: um job de dentro mostra a nota inteira, já aberta. |
| D7 | O job devolvido volta mesmo para o GP | A devolução (295) não desfazia o carimbo `faturamento_enviado_em`: o job seguia "Em faturamento", fora do envio em lote e dos pendentes da Home. Agora o carimbo sai quando nada mais cobre o job, e o finalizado volta a encerrado: a mesma regra da `cancelar_faturamento` (256). |

## Implementação

- `20261222960001_devolver_varios_envios.sql`: `devolver_envios_faturamento(uuid[], text)`, SECURITY INVOKER, que chama a `rejeitar_envio_faturamento` (inalterada) para cada envio. A recusa diz o código do job.
- `20261222960002_envio_devolvido_reabre_o_job.sql`: o gatilho `trg_envio_devolvido_reabre_job`, espelho do `envio_faturamento_marca_job`, e a limpeza dos já devolvidos (só os dois jobs do teste).
- `envios-para-devolver.ts` (com testes): os envios de uma linha, com as notas de cada um. `actions-rejeicao-envio.ts`: `devolverEnvios` no lugar de `rejeitarEnvio`. `rejeitar-envio-dialog.tsx`, `faturamento-list.tsx`, `faturar-drawer.tsx`.
- O aviso depois de devolver ainda dizia "rejeitado" (345): passa a "devolvido ao GP".

## Conferido no Sandbox (22/12/2026)

- Os jobs TES-1045/26 e TES-1046/26 foram criados, abertos e enviados em lote pela tela, em duas notas (R$ 10.000,00 e R$ 3.918,23), os dois jobs em ambas.
- Devolver a nota 1: o diálogo mostrou os dois jobs e as duas notas; os dois envios voltaram e as duas notas saíram da fila; a página do job mostrou a faixa com o motivo.
- Todos ou nenhum, em transação desfeita: um envio livre com um que já tem nota, nas duas ordens. Recusado com o código do job, nenhum devolvido.
- O job devolvido, com o gatilho: os dois jobs foram reenviados em lote (antes a lista os recusava). Devolvido só o TES-1045/26, ele saiu das duas notas e ficou sem o carimbo; o TES-1046/26 seguiu na fila, com R$ 9.000,00 e R$ 3.526,41. O finalizado que volta a encerrado, em transação desfeita.
- Expandir, busca, clique no job, "Todos" e o Devolver de um job (aberto e cancelado).

## Fica de fora

- O Faturar ainda diz "nota 1 de 2 do lote" no título.
