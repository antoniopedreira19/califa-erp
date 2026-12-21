# 341 — Exportar XLSX e Data de vencimento na aba Títulos a Receber

**Data:** 2026-12-21
**Status:** aceita e implementada em 21/12/2026.
**Quem decidiu:** Gustavo, pelo protótipo "Exportar XLSX · Contas a Receber"
(https://claude.ai/artifact/UrcTFywMJaVpJYKarVX4qL, uma rodada), sobre o padrão da
[298](298-exportar-xlsx-contas-a-pagar.md) e da [321](321-data-de-vencimento-em-titulos-a-pagar.md).
**Revê:** a [321](321-data-de-vencimento-em-titulos-a-pagar.md) no item 5 (a coluna deixa de ser só de Contas a Pagar).
**Migration:** nenhuma. Tudo o que a tela e a planilha leem já existe.

## O problema

O financeiro tirava a base de Contas a Pagar em XLSX (298), mas não a de Contas a Receber. E a lista de Títulos a
Receber mostrava só a Data prevista: o "venceu há X dias" conta pelo vencimento da nota, que não aparecia. Em
21/12/2026, 77 títulos em aberto na produção tinham a prevista depois do vencimento.

## Decisão

1. **Coluna Data de vencimento** à esquerda da Data prevista, igual à de Contas a Pagar (321): com filtro e ordem pelo
   título, o "venceu há X dias" embaixo do vencimento e, quando a prevista passa do vencimento, a prevista em vermelho
   com "atraso do cliente". O lápis fica colado na prevista. O recebimento avulso sem previsão segue com "—".
2. **Status em 120 px.** Com a coluna nova, Contas a Pagar estreita o Status para 100, onde "Inadimplente" não cabe
   (107). Em Contas a Receber ele fica nos 120 e a Descrição cede a diferença (opção `statusLargo` da planilha).
3. **Botão Exportar XLSX**, secundário (borda cinza), ao lado do "Recebimento avulso". Aparece em todos os status.
4. **O modal é o de Contas a Pagar:** quantos títulos vão e os filtros em vigor (status, recorte do Resumo, filtros e
   ordem dos títulos das colunas). Com títulos marcados, oferece "Todos os filtrados" (padrão) ou "Só os marcados".
   Aqui a seleção perde quem o filtro esconde, então o texto é "Só os títulos marcados na lista."
5. **O que vai:** as linhas que a tela mostra, na mesma ordem, **todas as páginas** (a lista pagina na tela).
6. **A planilha tem 46 colunas**, em sete blocos:
   1. Identificação: ID, Origem, Código (AV-/TR-), NF, Parcela, Emissão da NF, Descrição.
   2. Datas: Vencimento, Data prevista de recebimento, Prevista depois do vencimento, Primeira data prevista (só
      quando mudou), Data do recebimento, Situação do vencimento, Dias em atraso, Inadimplente desde, TRI, Competência.
   3. Valores: Débito, Crédito, Valor bruto, ISS/IRRF/PIS/COFINS/CSLL retidos, Total retido, Retenção (Retida ou
      Prevista), Valor recebido (líquido), Baixado (líquido + retidos), Saldo a receber, Status.
   4. Vínculos: Empresa, CNPJ emissor da NF, Regional (REG), Centro de custo, Subtipo, Jobs, Nome do job.
   5. Cliente: Cliente, Razão social, CPF/CNPJ (de quem paga: o cliente, ou o fornecedor na nota de BV).
   6. Recebimento: Conta prevista, Conta do recebimento, Conciliado.
   7. Auditoria: Emitido/lançado por, Emitido/lançado em.
7. **Mesma conta da tela.** Débito, Crédito, Status, Centro de custo, TRI, Empresa e REG saem de `linhaAReceber`. A
   transferência entre contas fica fora dos totais, como no rodapé: Débito, Crédito e Saldo a receber vazios ou zero,
   e o valor no Valor bruto. A retenção prevista é a que o Faturar informou (256), sobre o valor da parcela.
8. **Aba "Sobre a exportação":** relatório, data e hora, quem gerou, quantos títulos, os filtros e três totais já
   somados: o do Crédito, o recebido (líquido) e o **saldo a receber, que é o Total do rodapé da tela** (o rodapé
   soma só os em aberto).
9. **Formato e nome:** os da 298 (número puro com formato R$, data real à meia-noite UTC, cabeçalho congelado com
   filtro, largura pelo conteúdo). Arquivo `Contas_a_Receber_Califa_AAAA-MM-DD_HHmm.xlsx`, na hora de Brasília.
10. **Quem pode:** quem vê a página, administrador e financeiro. A Server Action confere o papel de novo.
11. **Auditoria:** cada exportação grava `contas_receber.exportada_xlsx`, com a quantidade de títulos.

## O que ficou de fora, e por quê

| Coluna | Destino |
|---|---|
| Observações | Fora: nem o título nem a nota têm o campo |
| BU | Fora: não existe no banco (como na 298) |

## Como ficou no código

- **Motor comum** `lib/financeiro/exportar-xlsx.ts`: formatos, data, nome do arquivo, download e `montarXlsx`
  (cabeçalho, filtro, larguras e a aba "Sobre"). Contas a Pagar passou a importar dele os helpers; a planilha de
  Contas a Pagar não mudou (62 colunas, mesmos formatos e totais, conferido no Sandbox).
- **Modal comum** `components/financeiro/exportar-xlsx-dialog.tsx` (saiu de `contas-a-pagar/`), com `relatorio`,
  `conteudo` e `textoDosMarcados`.
- **Contas a Receber:** `_exportar-contas-a-receber-xlsx.ts` (colunas), `actions-exportar-xlsx.ts` (Server Action só
  de leitura, em lotes de 150, por origem: nota, avulso, rendimento e transferência) e `titulos-list.tsx`.
- **Planilha de títulos:** prop `statusLargo` (opção da grade). As outras telas não mudam.

## Conferido no Sandbox (21/12/2026)

Como administrador, na largura de 1.756 px: a grade sem corte (só o "Registrar" da transferência, que já passava 2 px
antes); Inadimplentes com o "venceu há X dias"; a exportação dos 19 inadimplentes, lida de volta, com o Saldo a
receber somando R$ 470.353,10, igual ao rodapé; a auditoria gravada. O Exportar de Contas a Pagar segue igual. O GP
abre a página e volta para a Home (sem permissão financeira).
