# 298 — Exportar XLSX na aba Títulos a Pagar

**Data:** 2026-12-07
**Status:** aceita e implementada em 07/12/2026.
**Quem decidiu:** Gustavo, sobre o protótipo aprovado em 07/12/2026 (três rodadas: 04/12, 04/12 e 07/12). Combinado com Tiago e Antonio, donos do Contas a Pagar.
**Convive com:** o "Exportar planilha" da barra de seleção (Antonio, 03/12/2026), que segue igual.

## O problema

O financeiro precisa tirar a base dos lançamentos de Contas a Pagar para conciliar e cruzar fora do sistema. O único export era o da barra de seleção: só os títulos marcados, com 10 colunas.

## Decisão

1. **Onde:** um botão **Exportar XLSX**, secundário e discreto (borda cinza), na barra de cima da aba **Títulos a Pagar**, à esquerda da remessa. Ele aparece em **todos os status**, inclusive em Pagos, onde a remessa e o "+ Lançamento Avulso" continuam escondidos. As outras abas (PPs, Desembolsos, Recorrências, People, Cartão) ficam sem o botão: são filas de aprovação, e a aba Títulos já reúne todas as origens.
2. **Confirmação obrigatória:** o modal pergunta "Deseja exportar o relatório de Contas a Pagar em XLSX?" e mostra:
   - quantos títulos vão para o arquivo;
   - os filtros em vigor: empresa do cabeçalho, aba, status, origem, busca, período (quando vale), cada filtro pelo título de coluna e a ordem.
3. **Com títulos marcados**, o modal oferece "Todos os filtrados" (padrão) ou "Só os marcados". Os marcados contam como na barra de seleção, inclusive os escondidos pelo filtro.
4. **O que vai:** exatamente as linhas que a tela mostra, na mesma ordem. A tela não pagina, então é a lista inteira, não uma página.
5. **A planilha** tem 62 colunas, em sete blocos de leitura:
   1. Identificação: ID, Origem, Código, Parcela, Urgente, Justificativa da urgência, NF, Emissão da NF, Descrição.
   2. Datas: Vencimento, Data prevista de pagamento, Data do pagamento, Situação do vencimento, Dias em atraso, TRI, Competência.
   3. Valores: Débito, Crédito, Valor bruto, ISS/IRRF/PIS/COFINS/CSLL retidos, Total retido, Retenção (Retida ou Prevista), Juros, Valor pago (líquido), Baixado, Saldo em aberto, Status.
   4. Vínculos: Empresa, Regional, Centro de custo, Subtipo, Job, Nome do job, Cliente, Marca, Categoria, Serviço, Trimestre do job.
   5. Fornecedor: Fornecedor, CPF/CNPJ, Razão social.
   6. Pagamento: Forma prevista, Forma de pagamento, Conta prevista, Conta do pagamento, Remessa Santander, Conciliado, Dados bancários, PIX, Primeira data prevista, Pagamento fora do cadastro.
   7. Auditoria: Solicitante, GP responsável, Produtor responsável, Aprovado por, Aprovado em, Criado em, Observações.
6. **Mesma conta da tela:** Débito, Crédito, Status, Centro de custo, TRI, Empresa e Regional saem da montagem da própria tela (`linhaAPagar`). O Saldo em aberto leva o estorno de verba negativo (081, 8a), e a soma bate com o "Em aberto" da faixa.
7. **Formato:**
   - dinheiro como número puro, com formato R$ (a SOMA funciona);
   - datas em dd/mm/aaaa, gravadas à meia-noite UTC para o fuso não mudar o dia;
   - cabeçalho congelado, com filtro, e largura das colunas pelo conteúdo (teto de 60);
   - nome `Contas_a_Pagar_Califa_AAAA-MM-DD_HHmm.xlsx`, na hora de Brasília.
8. **Aba "Sobre a exportação":** relatório, data e hora, quem gerou, quantos títulos, os filtros e os totais do débito, do crédito e do saldo em aberto. Os totais vão como número já somado, nunca como fórmula: leitores que não recalculam mostravam a célula vazia, e o ExcelJS não grava o resultado zero junto da fórmula.
9. **Quem pode:** quem vê a página, administrador e financeiro. A Server Action confere o papel de novo.
10. **Auditoria:** cada exportação grava `contas_pagar.exportada_xlsx`, com a quantidade de títulos.

## O que ficou de fora, e por quê

Contado no banco em 07/12/2026:

| Coluna | Uso real | Destino |
|---|---|---|
| Ajuste sem NF | 2 lançamentos | Sem coluna; o valor entra no Total retido |
| Estornado | 1 estorno de baixa | Fora |
| Cartão | 13 títulos | Fora: a Forma de pagamento já diz "Cartão de Crédito" |
| Razão social e CNPJ da empresa | — | Fora: fica a Empresa |
| Banco, Agência, Conta, Tipo de conta, Tipo e Chave PIX | — | Viram duas colunas: Dados bancários e PIX |
| BU, Desconto, Multa | não existem no banco | Fora |

**Ficaram, por terem uso:**
- **Primeira data prevista:** 85 títulos repactuados. Só sai preenchida quando a data mudou; o banco grava a primeira data em todo título, e igual à prevista ela só repetiria a coluna.
- **Pagamento fora do cadastro:** 148 PPs.

## Como os dados chegam

- **O que a tela já tem:** vem dela.
- **O resto:** vem da Server Action `detalhesParaExportar` (`actions-exportar-xlsx.ts`), que só lê. Ela consulta por origem:
  - parcela de PP;
  - conta avulsa (avulso, recorrência e People);
  - parcela de desembolso;
  - devolução de verba;
  - fatura.
- **Remessa, conciliação e juros:** saem das remessas não canceladas e das baixas vivas.
- **Lotes:** de 150 ids, em paralelo; até 20 mil títulos por arquivo.
- **Dados bancários e PIX da PP:** os congelados na emissão (137) vencem o cadastro de hoje.
- **ExcelJS:** só carrega no clique.

Sem migration: tudo o que a planilha lê já existe.

## Fora de escopo

- O "Exportar planilha" da barra de seleção, que segue com as 10 colunas dele.
- Dados bancários do colaborador no título de People: o favorecido aparece na descrição.
