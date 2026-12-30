# 374 — Importar a planilha de movimentações

**Data:** 2026-12-30
**Status:** aceita e implementada em 30/12/2026. Conferida no Sandbox.
**Quem decidiu:** Gustavo, em 30/12/2026, sobre o protótipo.
**Relaciona-se com:** 356 e 370 (a Movimentação e a conta com aplicação), 309 (o centro do título) e [211](211-importacao-do-historico-da-planilha-financeira.md) (o histórico, que é outra carga).
**Migration:** `20261230120001_importar_movimentacoes.sql` (só uma função).

## O problema

Nas contas menores, o que entrou e saiu no banco precisava ser lançado um a um. O extrato em OFX não ajuda: não traz centro, empresa nem regional.

## Decisão

1. **"Importar planilha" na Movimentação**, na conta aberta. O modelo do Excel sai com as listas do cadastro. Colunas: data, descrição, valor (saída com menos), centro de custo, empresa, regional, transferência com, forma de pagamento e fornecedor ou cliente.
2. **Prévia antes de gravar.** Cada linha mostra o que vai acontecer: criar, transferir, dar baixa num título em aberto, já lançada ou o que falta. Os vazios de centro, empresa e regional se preenchem ali, várias linhas de uma vez.
3. **Não duplica.** Mesmo valor e sentido, até 3 dias de diferença: já lançada, fica de fora. Título em aberto até 15 dias: dá baixa nele. Cada movimento serve a uma linha só, e "É outro" cria mesmo assim.
4. **Tudo ou nada, até 300 linhas por vez.** A função do banco aceita 500, mas 500 levaram 7,9 s no Sandbox e o banco corta em 8 s; 300 levaram 4,9 s. O mesmo arquivo não entra duas vezes.
5. **Já conciliado por padrão**, com opção de desmarcar: a planilha vem do extrato.
6. **Datas:** do saldo inicial (ou do dia seguinte ao fechamento) até hoje.
7. **Transferência só entre contas do mesmo CNPJ.** Entre CNPJs é mútuo e segue pela tela dele.
8. **Baixa só pela tela** quando o título é desembolso, devolução de verba ou fatura, tem imposto retido, é compra no cartão ou PP com pagamento fora do cadastro. A action confere de novo na hora de gravar.
9. **Entrada aceita qualquer centro** (a devolução de fornecedor volta no centro do custo); saída não aceita centro de receita. Mútuo, IOF do mútuo, notas de sócio e rendimento ficam fora da lista.
10. **Fornecedor ou cliente fora do cadastro não impede:** entra sem vínculo, com o nome na descrição.

## Limite conhecido

Só casa com título sugerido para a conta aberta. Se ele está em outra conta, a linha aparece como "Criar": troque a conta do título antes de importar.

## Onde está

- Na Conciliação: `importar-planilha.tsx` (pop-up), `importar-regras.ts` (leitura, o que falta e a comparação, com teste), `importar-modelo.ts` (Excel) e `actions-importar.ts`.
