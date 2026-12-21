# 342 — As erratas devolvidas numa faixa própria da fila

**Data:** 2026-12-21
**Status:** aceita e implementada em 21/12/2026.
**Quem decidiu:** Gustavo, pelo protótipo "Erratas devolvidas numa faixa própria"
(https://claude.ai/artifact/VrzvfvoedL9EZt8VkiqWn5, v1), a pedido do Financeiro.
**Revê:** [333](333-devolver-errata.md) (o selo "Devolvida, aguardando Produção" na faixa Erratas) e
[338](338-devolver-errata-desfazendo.md) (a errata desfeita saía da fila).
**Relaciona-se com:** [339](339-selo-faturado-parcialmente-na-fila-de-erratas.md) (o selo ao lado).
**Migration:** nenhuma.

## O pedido

O Financeiro quer ver as erratas que devolveu separadas das que esperam revisão, numa faixa logo abaixo de
"Erratas".

## A regra

| # | Situação | Como fica |
|---|---|---|
| 1 | Onde | Faixa "Erratas devolvidas, aguardando Produção", entre "Erratas" e "Aberturas novas" |
| 2 | Devolvida com os números valendo (333) | Na faixa, com o selo **"Números mantidos"** e o "Revisar" branco: o Financeiro ainda pode registrar a revisão |
| 3 | Devolvida desfazendo (338) | Na faixa, com o selo **"Números desfeitos"** e o botão **"Ver job"**: não há o que revisar |
| 4 | Até quando | Até a Produção registrar a correção (uma errata nova). Aí o job volta para "Erratas", com "Reenvio" |
| 5 | Tirar a faixa do destaque no job (338) | Não tira o job da fila: o Financeiro continua vendo o que devolveu |
| 6 | Dica do selo | Quem devolveu, quando e o motivo |
| 7 | Filtro da coluna Abertura | Ganha "Aguardando Produção" (as desfeitas); a com números mantidos segue em "Revisar errata" |
| 8 | Dois selos na mesma linha | O segundo fica só com o ícone, e o rótulo vai para a dica, para caber na coluna Job |

O texto do pop-up "Devolver errata" muda junto: nas duas escolhas o job "vai para Erratas devolvidas" (antes, na
338, ele "saía da fila").

## Como o sistema faz

A errata desfeita tira o job da revisão (`abertura_em_revisao` falso), então ele não entrava na leitura da fila.
`listarFilaDeAbertura` lê antes as devoluções que desfizeram (`desfez`), acha as que ainda esperam a correção
(`desfeitasPendentesPorJob`, a mesma regra de `devolucaoDesfeitaPendente`, com testes) e põe esses jobs no `.or`
da leitura de sempre. Quando não há devolução desfeita, é uma leitura a mais que volta vazia. O campo novo
`JobNaFila.devolucaoDesfeita` traz a devolução e quem fez a errata devolvida, para a coluna "Enviado por".

## Onde mora

| O quê | Arquivo |
|---|---|
| A regra, com testes | `desfeitasPendentesPorJob` em `lib/calculos/devolucao-da-errata.ts` |
| A leitura | `devolucoesDesfeitasPendentes` e `listarFilaDeAbertura` em `financeiro/abertura-de-job/dados.ts` |
| A faixa, os selos e o "Ver job" | `fila-list.tsx` e `fila-celulas.tsx` |
| Os textos do pop-up | `escolha-da-devolucao.tsx` |

## Teste (21/12/2026, no Sandbox)

Na fila do administrador do Sandbox: a faixa nova com TES-1006/26, TES-1023/26 e TES-1035/26 ("Números
desfeitos", "Ver job") e TES-1012/26 ("Números mantidos", ao lado do "Faturado parcialmente", que agora cabe na
coluna); o topo da fila com "4 devolvidas"; o filtro da coluna Abertura com "Aguardando Produção · 3".
