# 368 — Movimentação: o que é do sistema e o que é do banco

**Data:** 2026-12-29
**Status:** aceita e implementada em 29/12/2026. Conferida no Sandbox. O estado "Bate" foi conferido por teste automático, não na tela.
**Quem decidiu:** Gustavo, em 29/12/2026, sobre o protótipo (Rodada 6).
**Relaciona-se com:** [299](299-movimentacao-da-conta.md) (a aba), [358](358-conferencia-da-conta-sem-extrato.md) (o saldo informado e o fechamento).

## O problema

- O "R$" repetido em cada célula polui a tabela.
- "Atrasado" e "Previsto" pareciam vínculos com a conta, quando o sistema só supõe uma conta até a baixa.
- A tela não dizia o que vinha do sistema e o que vinha do banco, e os saldos ficavam longe dos lançamentos.

## Decisão

1. **Números da tabela sem "R$".** Um aviso acima diz "Valores em reais".
2. **A conta suposta aparece na linha.** Embaixo de Atrasado e Previsto: "conta sugerida" (o sistema supôs) ou "conta escolhida" (o Financeiro trocou). A dica diz de onde ela veio, e o clique troca. O botão ⇄ saiu do fim da linha.
3. **Os saldos vão para um pé fixo**, com o selo **Sistema** ou **Banco** em cada número. Sistema e banco só se comparam no mesmo dia.
4. **"Mais informações"** (começa fechado) abre a conta de somar do sistema, do saldo anterior ao previsto, e a comparação com uma frase que diz o que a diferença significa e o que procurar.
5. **A tabela abre com o saldo anterior e fecha cada dia com o saldo dele.** Some com filtro ou busca, e no dia de um lançamento só.
6. Os cinco cartões do topo saem da conta corrente. A conta de aplicação continua com eles e com a faixa da decisão 336.

O "saldo conciliado" saiu da faixa: no lugar, a quantidade de lançamentos a conciliar.

## O que falta

- **Sugestão por empresa.** Aprovada, mas depende de saber de quais contas cada empresa paga e recebe. Até lá, a sugestão é a conta padrão do grupo (decisão 299).
- **Corrente e aplicação automática numa conta só.** Depende do acordo do Tiago (249, 336 e 340).

## Onde está

- `leitura-da-comparacao.ts` (e o teste): as contas, a frase da comparação e a origem da sugestão.
- `rodape-sistema-banco.tsx`: o pé. `conferencia-da-conta.tsx`: os diálogos de informar e fechar, sem mudança de regra.
- `movimentacao.tsx` e `page.tsx`. Sem migration. O saldo de hoje é lido à parte só quando o período aberto não inclui hoje.
