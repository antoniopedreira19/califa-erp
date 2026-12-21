# 321 — A Data de vencimento na lista de Títulos a Pagar

**Data:** 2026-12-16
**Status:** aceita e implementada em 16/12/2026. Revista pela 341 em 21/12/2026 (a coluna vale também em Contas a Receber).
**Quem decidiu:** Gustavo, pelo protótipo "Contas a Pagar · Data de vencimento"
(https://claude.ai/artifact/Wnxs3yayXjYYKhBph1ZTAn, duas rodadas).
**Revê:** a [195](195-planilhas-de-titulos-e-extrato-nas-mesmas-colunas.md) na grade de Contas a Pagar
(uma coluna a mais) e a [253](253-reverter-aprovacao-no-contas-a-pagar.md) na D5 (a forma do botão de
reverter na linha).
**Migration:** nenhuma. O vencimento já chegava à tela (`LinhaDaPlanilha.vencimento`).

## O problema

A linha mostrava só a Data prevista, mas o "venceu há X dias" conta pelo vencimento. Um título com a
prevista em 26/10 e o vencimento em 04/11 dizia "venceu há 42 dias" sem mostrar de qual data. O lápis e
o ↺, pequenos e sem nome, um embaixo do outro, não diziam o que faziam.

## Decisão

1. **Coluna Data de vencimento**, à esquerda da Data prevista, com filtro e ordem pelo título como as
   outras. Sem vencimento, "—". Vale em todos os status.
2. **O "venceu há X dias" fica embaixo do vencimento**, com a data em vermelho. O "venc. dd/mm" que
   ficava na prevista sai: a coluna já diz.
3. **Data prevista depois do vencimento:** continua em vermelho, com "multa e juros" embaixo.
4. **O lápis** vira um botão colado à direita da data prevista. **O reverter** fica embaixo, escrito:
   "↺ Reverter". As regras de quem edita e do que se reverte não mudaram.
5. **Em Contas a Pagar e, desde 21/12/2026, em Contas a Receber** ([341](341-exportar-xlsx-e-vencimento-em-contas-a-receber.md),
   com o Status nos 120 px). Conciliação › Títulos e Impostos a Pagar usam a mesma planilha e seguem como eram.

## Como ficou no código

- `PlanilhaDeTitulos`: prop `colunaVencimento` e `aoReverter` (no lugar de `sobOLapis`, que só esta tela
  usava).
- `colunas.ts`: opção `vencimento` em `colunasDaGrade` e `colunasFiltraveis`. Para caber sem rolagem
  lateral, com ela as vizinhas estreitam: Crédito 110, Fornecedor 156, Job 100, Centro de Custo 156 e
  Status 100. A largura mínima da tabela passa a 1.540 px.
- A ordem padrão da lista continua a da data prevista, e o Exportar XLSX já tinha o Vencimento.

## Conferido no Sandbox (16/12/2026)

Todos os status e o filtro People sem corte nem rolagem, na largura de 1.542 px de tabela; edição da
data prevista para depois do vencimento ("multa e juros") e de volta; pop-up do Reverter aberto e
cancelado; ordem pela coluna nova; as outras três telas com as larguras de antes.
