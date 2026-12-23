# 355 — A Base Completa em Contas a Pagar

**Data:** 2026-12-23
**Status:** aceita e implementada em 23/12/2026.
**Quem decidiu:** Gustavo, pelo protótipo "Contas a Pagar · Base Completa"
(https://claude.ai/artifact/5P7kkFe8TZEsY9LtGAAAFa) e pelas respostas de 23/12/2026.
**Revê:** a [328](328-visoes-em-contas-a-pagar.md): as visões passam a ser de uma tela, e Títulos a Pagar
é uma delas.
**Migration:** `20261223980001_visoes_da_base_completa.sql` (o `check` de `tela` aceita `base_completa`).

## O problema

Não havia um lugar com todos os lançamentos a pagar juntos. Títulos a Pagar só mostra o que já é título
(e os pagos dos últimos 90 dias); a PP em avaliação, rejeitada ou cancelada fica na aba PPs; o pago no
cartão, na aba Cartão.

## Decisão

1. **Aba "Base Completa"**, depois de Cartão, sem número de pendência.
2. **Entra tudo, menos a PP ainda no job** (nunca enviada ao financeiro): títulos a pagar e pagos, de todo
   o histórico, no cartão ou não, e as PPs e os desembolsos em avaliação, rejeitados e cancelados.
3. **Uma linha por parcela.** A baixa vem em colunas (data, conta, valor pago, retenções, juros).
4. **Só consulta e exportar.** Sem caixa de marcar, sem Baixar, lápis nem Reverter: a Ação tem só o ⓘ.
5. **As mesmas visões da 328, separadas:** Tudo, Em avaliação, A pagar, Pagos e Rejeitados e cancelados,
   e as que a pessoa salvar nesta aba.
6. **A coluna Situação** (em selo) no lugar do Status: Em avaliação, A pagar, Parcial, Pago, No cartão,
   Rejeitado e Cancelado. Colunas só da Base: Envio ao financeiro, Data da rejeição ou cancelamento,
   Rejeitado ou cancelado por e Motivo.
7. **A PP cancelada depois de rejeitada** e sem motivo próprio mostra "Rejeitada antes: <motivo da
   rejeição>" (no Sandbox, quase toda cancelada era assim).
8. **Rejeitado e cancelado não vencem:** sem o "venceu há X dias". O pedido em avaliação vence e mostra.
9. **Totais em cinco caixas**, que somam o Total: Pago, A pagar, Em avaliação e Rejeitado ou cancelado. O
   item pago no cartão aparece na lista e fica fora dos totais: quem sai da conta é a fatura.
10. **Exportar XLSX** leva todas as colunas da Base, mesmo as que a visão esconde.
11. **A aba só busca os dados quando é aberta pela primeira vez, e em partes** (`carregarParteDaBase`). A
    página não pesa mais para quem usa só Títulos a Pagar. A primeira parte traz desembolsos, estornos de
    verba e faturas e diz quais faltam; os avulsos vêm de 500 em 500 e as PPs de 300 em 300, de 4 em 4
    partes ao mesmo tempo, com "Carregando X de Y lançamentos…" na tela.

⚠️ **Correção de 23/12/2026: a Base em partes.** Na primeira versão a base vinha numa resposta só. Com os
3.831 lançamentos da Agência California ela tinha 7,6 MB, acima do limite de 4,5 MB da Vercel, e a página
quebrava ("Algo quebrou ao carregar esta página"). No Sandbox, com 90 lançamentos, não aparecia. Agora são
13 partes, a maior com 1 MB; conferido com os dados reais (só leitura): 3.831 linhas, nenhuma repetida.

## Como ficou no código

- `base-completa-list.tsx` (a aba), `actions-base-completa.ts` (a ação) e `dados-da-base.ts` (a leitura em
  partes), `_exportar-base-completa-xlsx.ts`.
- `montarPedidosForaDoTitulo` (`dados-dos-titulos.ts`): o pedido fora do título passa pela mesma montagem
  do título e ganha `visao.situacao`, o envio e o motivo.
- `visao/modelo.ts`: `TelaDeVisoes` (`TELA_TITULOS`, `TELA_BASE`) com os campos, o padrão e as visões de
  cada uma; `situacaoNaBase`, `casaNaBase` e `totaisDaBase`, com teste. `useVisoes`, `carregarVisoes`, as
  ações e o painel recebem a tela.
- `PlanilhaDeTitulos`: `somenteLeitura` (sem caixa, Baixar, lápis e Reverter) e `visao.soConsulta` (sem a
  coluna de marcar e com a Ação de 56 px); a célula pode ser selo (`texto.selo`).

## Conferido no Sandbox (23/12/2026)

Como administrador: 90 lançamentos, iguais ao banco (14 em avaliação, 22 a pagar, 33 pagos, 21 rejeitados e
cancelados); colunas novas com dado real; filtros; exportação; salvar, abrir por padrão e excluir uma visão
da Base (gravada com `tela = base_completa`, sem aparecer em Títulos a Pagar); Títulos a Pagar como antes.
