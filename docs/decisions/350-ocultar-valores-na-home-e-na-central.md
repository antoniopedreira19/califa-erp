# 350 — Ocultar os valores em R$ na Home e na Central Financeira

**Data:** 2026-12-23
**Status:** aceita e implementada em 23/12/2026.
**Quem decidiu:** Gustavo, pelo protótipo "Ocultar valores"
(https://claude.ai/artifact/H6pBFs2x4gLjrn48TuCkff, duas rodadas).
**Relaciona-se com:** [315](315-resumo-no-topo-da-central-financeira.md) (o Resumo da Central),
[320](320-home-do-financeiro.md) (a Home do Financeiro e do administrador).
**Migration:** nenhuma.

## O que é

Um botão de olho, "Mostrar valores" / "Ocultar valores", no canto de cima da **Home do
Financeiro**, da **Home do administrador** e da **Central Financeira**. Com os valores ocultos,
todo valor em R$ dessas telas vira "R$ ••••••".

## As regras

1. **Começa oculto toda vez que o sistema é aberto** (aba nova ou navegador fechado e aberto de
   novo). Dentro da mesma aba, a escolha vale para as três telas e sobrevive ao recarregar
   (`sessionStorage`, chave `califa:valores-ocultos`).
2. **O que se oculta:** saldos, previstos do mês, valores em atraso, faturamento, próximos dias, os
   quadros de Pagar e Receber da Central, os maiores atrasos e os eixos e o cartão do gráfico.
3. **O que continua visível:** quantidades, nomes, datas, abas, status e a forma do gráfico, para a
   tela continuar navegável.
4. **O valor oculto não vai para a página**: nem no texto, nem em `title` ou `aria-label`, e a cópia
   não o leva. É proteção de tela, contra quem olha por cima do ombro; o número continua chegando
   ao navegador de quem tem acesso a ele.
5. **Fora dessas telas nada muda**: sem o `ProvedorValoresOcultos`, o `Valor` mostra o número.

## Onde está

- `components/valores-ocultos.tsx`: `ProvedorValoresOcultos`, `useValoresOcultos`, `Valor` e
  `BotaoValoresOcultos`.
- Home: `app/(app)/home/_financeiro/home-do-painel.tsx` (o provedor e o botão), `painel.tsx` e
  `proximos-dias.tsx`.
- Central: `app/(app)/financeiro/page.tsx` (o provedor e o botão), `_resumo/resumo-financeiro.tsx` e
  `_resumo/grafico-dez-dias.tsx`.

Valor novo em R$ nessas telas passa por `<Valor texto={...} />`, senão ele aparece com os outros
ocultos.
