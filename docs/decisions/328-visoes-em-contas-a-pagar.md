# 328 — Visões em Contas a Pagar: cada pessoa escolhe colunas e filtros

**Data:** 2026-12-17
**Status:** aceita e implementada em 17/12/2026.
**Quem decidiu:** Gustavo, pelo protótipo "Contas a Pagar · Configuração de visão"
(https://claude.ai/artifact/S7vcZnZS8MQWiTGszpD6vZ, duas rodadas). A ideia veio do time, inspirada no
PubliManager.
**Revê:** a [195](195-planilhas-de-titulos-e-extrato-nas-mesmas-colunas.md) e a
[321](321-data-de-vencimento-em-titulos-a-pagar.md) na grade de Títulos a Pagar (as colunas passam a ser
da pessoa) e a [165](165-filtro-por-coluna-nas-listas.md) em onde o filtro do título mora nesta
tela.
**Migration:** `20261217900001_visoes_do_grid.sql` (duas tabelas novas).

## O problema

Cada pessoa do time precisa de colunas diferentes em Títulos a Pagar, e todas juntas não cabem. Em tela
de notebook (1.366 px), a Ação, o Status e a REG já ficavam fora da área visível.

## Decisão

1. **Visão** é um conjunto salvo com nome: colunas na ordem, filtros (com o Status e a Origem), filtro e
   ordem dos títulos das colunas, títulos por página e modo (lista ou cards). O seletor fica no topo da
   lista, com a contagem de títulos de cada uma. O "*" no nome é mudança não salva.
2. **Do sistema, iguais para todos e sem edição:** Em aberto, Atrasados, Vencendo hoje, em 7 dias, em 30
   dias e Pagos em 7 dias. "Aplicar e Salvar" numa delas cria uma visão da pessoa.
3. **As da pessoa são só dela.** Nem o administrador vê. Compartilhar com o time ficou para depois.
4. **"Atrasados" e "Vencendo" contam pelo vencimento;** título sem vencimento usa a data prevista. O
   "Vencendo em 7 dias" do resumo, que contava pela data prevista, passou a contar igual.
5. **Painel lateral** com as abas Colunas (busca, ligar e desligar, arrastar, grupos por tipo, restaurar
   o padrão) e Filtros (períodos rápidos, filtros fixos e "Adicionar condição"). "Aplicar" vale na
   sessão; "Aplicar e Salvar" grava.
6. **O Débito não desliga**, e a seleção e a Ação ficam sempre. A **Ação é fixa à direita**.
7. **Coluna desligada leva junto o filtro do título dela:** filtro que ninguém vê engana.
8. **Rodapé de totais** (Selecionado, Total, Pago e Em aberto) sobre todos os títulos filtrados, no lugar
   da linha de total, que somava só a página. Pago + Em aberto = Total; o estorno de verba abate. **O item
   pago no cartão não entra:** quem sai da conta é a fatura, que já está na lista.
9. **O Exportar XLSX continua completo**, e leva no resumo a visão e os filtros dela.
10. **Chegando por um número do Resumo da Central (315), a lista abre em "Em aberto" sem filtro nenhum,**
    qualquer que seja a visão padrão: tem de somar o número clicado.

11. **O botão de Status não apaga o período da visão, só o suspende** (correção de 17/12/2026). Em
    "Atrasados", clicar em Pagos e voltar para A pagar mostra de novo só os atrasados. Antes o filtro se
    perdia e a visão "* Atrasados" listava todos os títulos em aberto.

## Como ficou no código

- `contas-a-pagar/visao/`: `modelo.ts` (catálogo de campos, filtros e visões do sistema, com teste),
  `use-visoes.ts`, `carregar.ts`, `barra.tsx`, `painel.tsx` e `rodape-e-cards.tsx`. Ações em
  `actions-visoes.ts`; o formato em `lib/validations/visao-do-grid.ts`.
- **Campo novo:** uma linha em `DEFINICOES` (`modelo.ts`). Se o dado não está no título, entra em
  `TituloRow.visao`, obrigatório em todas as origens (`dados-dos-titulos.ts`).
- `PlanilhaDeTitulos` ganhou a prop `visao`; sem ela, nada muda (Conciliação › Títulos, Contas a Receber e
  Impostos a Pagar). As células se acham pela `key`.
- `useFiltrosDeColuna` ganhou `controlado`: o filtro mora na tela. Só Títulos a Pagar usa.
- As ações **não** chamam `revalidatePath`: a página é a mais pesada do sistema. A tela guarda o que
  gravou e o prefere à versão do servidor enquanto for mais nova.
- A mudança não salva fica no `sessionStorage`, por visão e por pessoa: abrir um título e voltar não perde.
- Outra lista com visões: acrescentar a tela no `check` de `tela` das duas tabelas.

## Conferido no Sandbox (17/12/2026)

Como administrador: criar, salvar, renomear, abrir por padrão, descartar e excluir, com o banco ao lado;
recarregar, sair e voltar; arrastar coluna; todas as 38 colunas com dado real; filtros, filtro do título e
contagens; cards; seleção; chegada pelo Resumo; 1.771 e 1.366 px. Conciliação › Títulos, Contas a Receber e
Impostos a Pagar com as larguras, o total e os filtros guardados de antes.

## Fora desta entrega

- Compartilhar visão com o time.
- O período "Pago em" do resumo (status Pagos e Todos) continua separado e não é salvo na visão; o filtro
  "Data de pagamento" do painel é.
