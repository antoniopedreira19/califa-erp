# 339 — Selo "Faturado parcialmente" na faixa Erratas da Abertura de Job

**Data:** 2026-12-21
**Status:** aceita e implementada em 21/12/2026.
**Quem decidiu:** Tiago, pelo protótipo "Faturado parcialmente na fila de erratas"
(https://claude.ai/artifact/QxosFgUb3gg35HXUfWqhPz), aprovado com "Pode implementar".
**Relaciona-se com:** a 279 (nota parcial do Novo faturamento: a errata segue, com trava por valor),
[337](337-errata-de-remanejamento-depois-do-envio.md) (faturado por inteiro: só remanejamento),
[333](333-devolver-errata.md) e [338](338-devolver-errata-desfazendo.md) (devolver a errata).
**Migration:** nenhuma.

## O problema

Na 279, o job que o financeiro já faturou em parte pelo Novo faturamento continua recebendo errata que muda o
valor. Na faixa Erratas da fila de abertura nada dizia isso: o financeiro só descobria ao abrir a revisão, ou
não descobria. Em 21/12, na produção, 28 das 109 erratas que mudaram o faturamento chegaram com o job já tendo nota
emitida (13 jobs).

## A regra

1. **Quando o selo aparece:** o job está na faixa Erratas, a revisão muda o faturamento previsto (antes ≠ depois,
   no centavo; errata só de organização ou só de save fica de fora), e as notas emitidas do job (sem as
   canceladas) somam mais que zero e **menos** que o faturamento previsto de antes da errata.
2. **Faturado por inteiro não entra:** lá a errata só remaneja e o valor não muda (337).
3. **O selo** (laranja desde 28/12/2026, ver a [363](363-importar-planilha-na-edicao-do-job.md)): "Faturado parcialmente", na segunda linha da coluna Job, em vermelho de fundo claro (borda e texto no
   vermelho da California, fundo 6%) — pedido do Tiago, em evidência sem parecer o botão "Revisar". Com a errata
   também devolvida (333), os dois selos ficam lado a lado.
4. **A dica:** quanto já saiu em nota e em quantas notas, o previsto de antes da errata, para onde ela o leva (com a
   diferença) e o lembrete de que o valor do job não pode ficar abaixo do já emitido (279). Se a errata (anterior à trava
   da 279) deixa o previsto abaixo do já emitido, a dica diz quanto.

## Onde mora

- Dados: `listarFilaDeAbertura` em `app/(app)/financeiro/abertura-de-job/dados.ts` lê as notas emitidas só dos jobs
  em revisão, numa leitura (`notasEmitidasDosJobs`); a regra é `faturadoParcialmenteDaErrata`; o campo é
  `JobNaFila.faturadoParcialmente` (obrigatório; `null` fora da fila).
- Tela: `fila-celulas.tsx` (selo `faturadoParcialmente`) e `fila-list.tsx` (selo e `dicaDoFaturadoParcialmente`).

## Conferido no Sandbox em 21/12/2026 (admin, fila da Abertura de Job)

- Selo em TES-1003/26 (R$ 10.000,00 em nota; errata de R$ 48.713,81 para R$ 48.017,89), TES-1012/26 (R$ 3.000,00 em
  3 notas; ao lado do "Devolvida") e TES-1025/26 (R$ 131.500,00 em 2 notas; errata antiga que leva o previsto a
  R$ 131.337,14 — a dica avisa os R$ 162,86 abaixo do emitido).
- Sem selo: TES-1008/26 (errata que não muda o valor), TES-1029/26 (faturado por inteiro) e os jobs sem nota.
