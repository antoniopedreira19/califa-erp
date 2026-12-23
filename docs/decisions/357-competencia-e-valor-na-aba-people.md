# 357 — Filtro por competência e por valor na aba People de Contas a Pagar

## Status

Aceita e implementada em 2026-12-23.

## Contexto

A aba People de Contas a Pagar (`people-list.tsx`) filtra por nome, documento
anexado, tipo, contratação, empresa e regional, mas não por mês de competência
nem por valor. O Financeiro pediu os dois, com faixa de valor como nas outras
listas.

## Decisão

- **Competência e Valor filtram pelo título da coluna**, com o mesmo funil de
  Títulos a Pagar, Desembolsos e Recorrências (`useFiltrosDeColuna`).
  - **Competência:** lista dos meses, na ordem do calendário, com a contagem
    de cada um; marca um ou vários.
  - **Valor:** faixa "De / Até".
- **O funil vem depois dos filtros de cima.** A faixa "Mostrando X de Y
  pagamentos" aparece quando algum título filtra ou ordena, com "Limpar filtros
  e ordem".
- **Uma ordem por vez.** A seta do Valor saiu: Valor ordena pelo funil.
  Escolher a ordem do funil desliga a do Colaborador, e clicar no Colaborador
  desliga a do funil (os filtros ficam).
- **O funil não é guardado no navegador**, como os outros filtros da aba:
  sair da tela esquece.
- Paginação volta à página 1 quando o funil muda.

Foi escolhida entre duas formas no protótipo: no título da coluna × campos na
barra de filtros.
