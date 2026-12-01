# 293 — O recebimento avulso: uma regional ou TD, qualquer centro de custo

**Data:** 2026-11-30
**Status:** aceita e implementada em 30/11/2026 (conferida no Sandbox).
**Número:** nasceu como 291 em 30/11; no envio ao main, a 291 e a 292 já eram de outras sessões, e ela virou 293.
**Quem decidiu:** Tiago (30/11/2026). Na revisão do recebimento avulso, diante da recomendação em ordem, respondeu "concordo com as recomendações". Sobre o centro de custo, entre "todos os tipos ativos" e "só os de entrada", escolheu **"Todos os tipos ativos"**.
**Migrations:** nenhuma (a regra fica no servidor, como no avulso a pagar).
**Relacionadas:** [124](124-recebimento-avulso-transferencia-e-rendimento.md) (o recebimento avulso e o rendimento), [231](231-notas-de-socio-no-tipo-15.md) (a nota de sócio, sem rateio), [272](272-recorrencias-lista-unica-e-conta-que-varia.md) e [285](285-lancamento-avulso-formulario-documentos-e-retencao.md) (a regional ou o TD da tabela da empresa), [286](286-avulso-pela-linha-do-banco-e-retencao-no-lancamento.md) (o avulso pela linha do banco).

## O problema

O recebimento avulso ficou como nasceu na 124, enquanto o avulso a pagar mudou na 285:

- **Centro de custo.** O formulário só oferecia os tipos de entrada (01 Receita, 10 Receita Financeira, 12 Empréstimos, 15 Distribuição de Lucro). O próprio texto da tela, porém, mandava lançar ali "devolução de fornecedor". Pela tela, então, uma devolução virava 01 Receita, quando deveria reduzir o custo. Os 3 recebimentos avulsos da produção que eram devolução ou ajuste foram criados por fora, já com tipos de custo (02 e 04).
- **Regional.** O rateio era livre (qualquer regional, qualquer percentual). O servidor não conferia se a regional era da empresa.
- **Auditoria.** Registrava valor, empresa, data e descrição, mas não o rateio, o centro de custo nem o "Recebido de".
- **Linha do banco.** No "Lançar avulso" da Conciliação, trocar de cartão (por exemplo, ir em "Antes da NF" e voltar) apagava a descrição, o valor e a data que vieram da linha.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Centro de custo | Qualquer tipo ativo, como no avulso a pagar. A devolução de fornecedor volta no tipo do custo e o reduz. O servidor confere que o tipo está ativo e que o subtipo é dele e também está ativo. |
| D2 | Regional | A mesma regra do avulso a pagar (285 D2): uma regional da empresa (100%) ou **Todas (TD)**, pela tabela da empresa (Admin › Rateios regionais). Sem rateio livre. Vale para o recebimento avulso e para o rendimento. A nota de sócio (231) continua sem rateio. O servidor converte a escolha no rateio (`rateioDaRegional`) e recusa regional de outra empresa. |
| D3 | Auditoria | `conta_avulsa.criada` passa a registrar a regional escolhida, o rateio gravado, o tipo e o subtipo e o "Recebido de" (cliente ou fornecedor). |
| D4 | Linha do banco | Trocar de cartão não apaga o que veio da linha: descrição, valor e data voltam depois de limpar o formulário. |

## Fora desta entrega (próximo passo, com protótipo antes)

- Documentos no recebimento avulso (comprovante e recibo, com tipo), no mesmo componente do avulso a pagar. Sem cadastro de NF e sem retenção: retenção sofrida continua na baixa (125), e a 286 D6 exclui o ajuste do título a receber.
- Editar o recebimento avulso em aberto. Hoje só a data prevista se edita; para corrigir o resto, é preciso excluir e lançar de novo.
- O formulário em blocos, como o da 285.

## Onde está

- `app/(app)/financeiro/contas-a-receber/recebimento-avulso-dialog.tsx`: o seletor de regional (`RegionalDaEmpresa`), os tipos do centro de custo, o texto do cartão e o `reaplicarInicial`.
- `app/(app)/financeiro/contas-a-receber/actions-recebimento-avulso.ts`: o schema com `regional`, a conferência do centro de custo, a auditoria e `tabelasDoTdDoRecebimento`.
- `lib/financeiro/rateio-da-regional.ts`: `tabelasDoTd` (as tabelas de TD de todas as empresas, com o nome das regionais).

## Conferido no Sandbox (30/11/2026)

AV-00015 (California, TD, 02 Custo Operacional, R$ 100,00, entrada). O rateio gravado é a tabela 2026 (NE 25 · NO 20 · RJ 25 · SP 30), e a auditoria traz `regional: "td"`, o rateio e o centro de custo.

Não exercitados pela tela: o rendimento e o D4 (trocar de cartão no "Lançar avulso" da linha do banco).
