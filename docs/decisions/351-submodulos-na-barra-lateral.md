# 351 — Submódulos na barra lateral: Financeiro, Relatórios, People e Cadastros

**Data:** 2026-12-23
**Status:** aceita e implementada em 23/12/2026; D4 revista e D8 (Freelancers) acrescentada no mesmo dia.
**Quem decidiu:** Gustavo, pelo protótipo "Sidebar · submódulos" (23/12/2026): a forma do Financeiro, com "Fluxo de Caixa" em maiúscula, e o mesmo padrão em Relatórios, People e Cadastros.
**Protótipo:** https://claude.ai/artifact/NSywdg4GgXpfGqGouCEKmx
**Relaciona-se com:** a barra recolhida que abre ao passar o mouse e o Cadastros como item da barra (handoff de 10/11/2026).

## O problema

Para chegar a uma tela de dentro de um módulo era preciso passar pelo hub dele (a Central Financeira, /rh, /relatorios, /cadastros). A barra lateral só levava ao hub e não dizia em qual tela do módulo a pessoa estava.

## Decisões

| # | Tema | Decisão |
|---|---|---|
| D1 | Quais módulos | Os que têm hub com cartões: **Financeiro, Relatórios, People e Cadastros**. Os submódulos são os cartões do hub, na mesma ordem e com o mesmo nome, mais uma **"Visão geral"** no topo, que leva ao hub. O hub continua sendo a entrada do módulo. |
| D2 | Abrir e fechar | Clicar no nome do módulo leva ao hub e abre o grupo. A seta à direita só abre e fecha, sem sair da tela. A altura anima. |
| D3 | Destaque | Grupo aberto: o submódulo ativo ganha fundo e um traço vermelho na linha guia, e o módulo fica só sinalizado (ícone vermelho, texto branco). Grupo fechado ou barra recolhida: o módulo acende inteiro, como antes. |
| D4 | Estado guardado | **Um grupo aberto por vez:** abrir um módulo fecha o que estava aberto. O grupo aberto fica guardado no navegador (`califa.sidebar.grupo`). Entrar numa rota de um módulo abre o grupo dele e fecha os outros; numa tela sem grupo (Home, Jobs), fica aberto o último. |
| D5 | Barra recolhida | Sem flyout: a barra já se abre inteira ao passar o mouse e mostra os submódulos ali. Recolhida, só o ícone do módulo acende. |
| D6 | Permissões | Cada submódulo é filtrado pela mesma matriz do hub (`lib/permissoes.ts`). O Produtor vê Cadastros sem Clientes. Os outros grupos não mudam por papel hoje, porque todas as telas deles valem para os mesmos papéis do módulo. |
| D7 | Rotas que não são um cartão | Desembolsos continua item próprio e não abre o Financeiro. As abas da DRE (`*-historico`) acendem DRE, a de notas por CNPJ acende Faturamento, e o Organograma acende Colaboradores. A tela do job no Financeiro (`/financeiro/jobs/…`) e a do projeto acendem só o módulo, porque vêm tanto da Abertura quanto do Resultado. |
| D8 | Freelancers | Entra no mesmo padrão, com as abas de `/freelancers` como submódulos: **Dashboard** (o hub, com o nome da aba), Solicitações, Freelancers e Responsáveis. Responsáveis só para Admin, RH e Financeiro, como no layout do módulo. O cadastro de cada freelancer, o novo e os contratos acendem "Freelancers", como na aba. As abas continuam na página. A barra não mostra o número de solicitações pendentes. |

## Implementação

- `components/sidebar.tsx`: `NavFilho` (href, label, `exato`, `prefixos`, permissão) e `filhos` nos quatro itens. A regra de "item mais específico" (Financeiro × Desembolsos) virou a função `itemAtivo`, usada também para saber qual grupo abrir pela rota.
- Links dos submódulos com `prefetch={false}` (docs/PERFORMANCE.md). Nenhuma consulta nova: a barra não mostra contagem de pendências.
- O cartão "Fluxo de caixa" da Central continua com o nome antigo; só a barra mudou para "Fluxo de Caixa".
