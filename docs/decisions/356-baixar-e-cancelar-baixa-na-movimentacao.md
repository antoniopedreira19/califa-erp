# 356 — Movimentação da conta: "Baixar", "Cancelar a baixa" e o documento num pop-up

**Data:** 2026-12-23
**Status:** aceita e implementada em 23/12/2026. Conferida no Sandbox (pagamento e recebimento, baixa e cancelamento, papel GP barrado). Itens 6 e 7 acrescentados no mesmo dia, a pedido do Gustavo, e conferidos no Sandbox.
**Quem decidiu:** Gustavo, em 23/12/2026. É a primeira entrega da proposta "Conciliação só com a Movimentação" (itens B5 e B8), a parte que não mexe no banco nem esconde nada. O Tiago recebeu a proposta inteira em 23/12; o resto (grupos, conferido na mão, fechamento sem extrato, esconder as abas) espera a resposta dele.

## O problema

A conciliação sem extrato (decisão 299) deixa o Financeiro conferir a conta pela Movimentação, mas a baixa e o cancelamento da baixa ficam em outras telas. Para dar baixa num previsto, o Financeiro sai para a aba Títulos ou para Contas a Pagar/Receber; para desfazer uma baixa errada (foram 395 cancelamentos em 45 dias na produção), vai à tela de cada documento.

## Decisão

1. **"Baixar" na linha prevista ou atrasada.** Abre a **mesma baixa** da aba Títulos e das listas (`BaixaTituloDialog` a pagar, `BaixaRecebimentoDialog` a receber, `TransferirDialog` na transferência), com a conta da tela já escolhida. As regras de sempre continuam: cartão só pela fatura, baixa parcial, retenções, juros e desconto. Depois da baixa, a linha vira "A conciliar" na data do pagamento.
2. **"Cancelar a baixa" (↶) na linha a conciliar.** Pede o motivo (pelo menos 10 caracteres) e usa o `cancelarBaixa` das outras telas: o lançamento sai da conta, com os juros e a multa, e o título volta a Previsto, ou a Atrasado se a data já passou.
3. **Onde o ↶ aparece:** só no lançamento "a conciliar" cuja baixa as outras telas já cancelam: título a receber, avulsa (e recorrência) e parcela de PP pelo lançamento; desembolso, devolução de verba, fatura de cartão e transferência/mútuo pelo documento. Imposto, juros, estorno, recebimento antes da NF, lançamento manual e câmbio continuam pela tela deles.
4. **O conciliado não se cancela daqui.** Conciliado na mão: desfaz-se a conciliação (duplo clique) antes. Ligado ao extrato: desfaz-se a ligação antes. O banco segue conferindo o papel, o período fechado e a fatura fechada.
5. **Sem migration.** A leitura da Movimentação ganha uma consulta: a origem dos lançamentos "a conciliar" da página (até 100), para mostrar o ↶ só onde ele funciona.
6. **O lápis abre o documento num pop-up, sem sair da tela** (antes levava à página do título ou à aba Desembolsos). A avulsa (também recorrência e folha) abre com o mesmo desenho do título na aba Recorrências (`corpo-do-titulo.tsx`): detalhes, rateio, anexos, histórico e Editar, Baixar, Excluir ou Cancelar baixa conforme o status. O desembolso abre a tela do pedido (`TelaDoDesembolso`), como na aba Desembolsos. Cada ação recarrega o pop-up e a Movimentação ao fundo.
7. **O selo diz só "Conciliado".** Por ora toda conciliação é feita na mão, então a palavra "na mão" saiu da linha. Quem conciliou e quando ficam na dica do selo ("Conciliado por …").

## Desempenho

O "Baixar" lê o título pela mesma função da aba Títulos (`carregarTitulosDaConciliacao`), para a baixa ser idêntica e as regras ficarem num lugar só. É a leitura pesada da aba, feita só no clique. No Sandbox, abre em cerca de 1 s (o primeiro clique do servidor de desenvolvimento, até 3,8 s). **Na produção, com muito mais títulos, deve ser mais lento.** O próximo passo, se pesar, é a função aceitar o título pedido e ler só ele, o que mexe no arquivo da aba Títulos (frente do Tiago): fica para combinar com ele.

## Como fica no código

- `app/(app)/financeiro/conciliacao/baixa-da-linha.tsx` (novo): os diálogos de baixa e o de cancelar.
- `app/(app)/financeiro/conciliacao/cancelamento-da-linha.ts` (novo, com teste): qual cancelamento cada origem de lançamento usa.
- `actions-movimentacao.ts`: `lerBaixaDaLinha` e `cancelarBaixaDaLinha`.
- `movimentacao-dados.ts`: o campo `cancelavel` da linha (`movimentacao-tipos.ts`).
- `movimentacao.tsx`: os botões, o aviso verde depois da ação e a coluna de ação de 84 para 140 px (a tabela, de 1.528 para 1.584 px); o lápis vira botão do pop-up, e o "na mão" sai do selo.
- `app/(app)/financeiro/conciliacao/documento-da-linha.tsx` (novo): o pop-up do documento. `actions-movimentacao.ts` ganha `abrirAvulsaDaLinha` (a carga da página `/avulsa/[id]`, com as listas da edição) e `abrirDesembolsoDaLinha`. `EdicaoDaLinha` troca `link` por `avulsa` e `desembolso`. No Sandbox, o pop-up abre em cerca de 0,8 s.
