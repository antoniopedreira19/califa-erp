# People — Dashboard panorâmico do time (headcount, movimento, custo, diversidade)

**Data:** 2026-12-08
**Status:** Design aprovado — próximo passo é o plano
**Quem pediu:** Antonio, olhando a central `/rh`.
**Onde entra:** nova rota `app/(app)/rh/dashboard/page.tsx`, acessível por um novo card "Dashboard" na central `/rh` (ao lado dos 7 existentes).

## Intenção e porquê

Hoje a central `/rh` responde pergunta operacional ("o que eu preciso fazer agora em cada módulo?"). Falta a visão executiva que o time de RH usa pra planejar endomarketing, ações de D&I e conversas com liderança:

- **Quanta gente entrou e saiu, e quando?** — pra ler sazonalidade e turnover.
- **Como o time está distribuído?** — por empresa, regional, área.
- **Quanto a folha custa?** — bruto e líquido por mês.
- **Quem é esse time em termos de diversidade?** — gênero, raça, orientação sexual, PCD, parentalidade.

Esses números hoje saem só manualmente (contando a lista de `/rh/colaboradores`, cruzando folha e benefícios em planilha). A ideia é consolidar tudo numa tela única, pronta pra abrir numa reunião de RH.

## Objetivos

- Rota nova `/rh/dashboard` com acesso igual à central (admin / rh / financeiro).
- 6 KPIs no topo (headcount ativo, contratações no mês, rescisões no mês, turnover anualizado, folha bruta do mês, folha líquida do mês) com delta mês-vs-mês, mesmo visual de `/financeiro`.
- Gráfico de barras agrupadas com contratações vs rescisões mês a mês no ano filtrado.
- 3 donuts de composição: por empresa, por regional, por área/função.
- Gráfico de linhas com folha bruta e folha líquida mês a mês.
- Seção de Diversidade: 5 blocos agregados (gênero, etnia, orientação sexual, PCD, pais/mães), cada um mostrando "N não informaram" pra o RH ler cobertura do dado.
- Filtros de topo: Ano (default: ano corrente) e Empresa (default: todas).

## Não-objetivos

- Não mostrar lista nominal em nenhum lugar do dashboard. Tudo é agregado.
- Não oferecer drill-down clicável em V1 (clicar num donut não leva pra lista filtrada ainda).
- Não oferecer export CSV em V1.
- Não comparar ano x ano (só o ano filtrado).
- Não cobrir nacionalidade — campo não existe no banco.
- Não quebrar por regional além de "composição". Filtro de topo só por empresa.
- Não criar views SQL novas no V1. `vw_dre_despesa_pessoal_ajustada_mensal` já resolve a folha.

## Anti-objetivos

- **Vazar PII via agregado minúsculo.** Mostrar "1 pessoa trans não-binária na regional X" identifica indiretamente. Qualquer bucket < 5 pessoas vira "outros" ou fica fora do breakdown por empresa/regional.
- **Confundir "não informou" com zero.** Donut de etnia sem "não informado" dá a impressão de 100% de cobertura — isso induz leitura errada. "Não informado" é sempre a última fatia, em cinza-neutro.
- **Trazer cru pro cliente.** 608 colaboradores × 12 meses × 5 dimensões de diversidade vira dado pesado. Agregar no SQL (GROUP BY) ou no server component, nunca passar lista nominal pro componente de gráfico.
- **Ignorar a view do DRE ajustado.** Somar `folhas_pagamento.salario_base` direto e esquecer o ajuste de benefícios (ADR 174) infla "Pessoal" e some com o ajuste de ~R$54k/mês. Folha bruta/líquida no V1 vem de `vw_dre_despesa_pessoal_ajustada_mensal` + `folhas_pagamento` juntas, não de uma só.

## Constraints

- **Performance (`docs/PERFORMANCE.md`):** todas as queries do server component rodam em paralelo (`Promise.all`); nenhuma `select("...embed:tabela(*)")` só pra contar; `force-dynamic` + sem `prefetch` em nada.
- **Visual (`docs/09-identidade-visual-ui.md`):** paleta California, cards com `shadow-soft`, ícones lucide, mesmo estilo de KPI de `/financeiro`.
- **Permissões:** `administrador | rh | financeiro` (idêntico a `/rh`). Redireciona pra `/home?reason=sem_permissao_rh` se não tiver.
- **RLS:** o módulo já filtra por `tenant_id`. Não precisa policy nova.
- **PII:** nada identificável individual na tela. Cuidado especial com breakdown por empresa/regional + diversidade (interação pode identificar).
- **Multi-tenant:** 2 tenants reais — toda query filtra `tenant_id = session.activeTenant.id`.
- **Ortografia:** todas as strings visíveis em pt-BR com acento correto.

## Approaches

Discutimos três formas de construir:

- **A) Server component + ilhas client pros gráficos.** Página server-side `force-dynamic`, dispara todas as queries em paralelo (`Promise.all`), KPIs renderizam no servidor como cards shadow-soft, e os 3 gráficos (barras mensais, linhas de custo, donuts) são `"use client"` com Recharts recebendo dado pronto por prop. É exatamente o padrão de `/financeiro/page.tsx` e respeita `docs/PERFORMANCE.md`. **Escolhida.**
- **B) Tudo client-side com filtros reativos.** Filtros de ano/empresa trocam dado sem reload via fetch. Rejeitada porque o filtro mexe em 90% dos dados da tela — reload é mais simples, foge do padrão da casa, e os filtros são raros (RH abre a tela, filtra 1-2 vezes, sai).
- **C) Migrations de views agregadas primeiro, dashboard magro depois.** Views SQL (`vw_people_headcount_mensal`, `vw_people_diversidade`, etc.) reutilizáveis em relatórios futuros. Rejeitada por enquanto porque: (1) não está claro ainda qual corte exato vai pegar no uso real; (2) a view ajustada do DRE já resolve o pedaço mais sensível (folha); (3) o padrão de converter em view só quando o mesmo cálculo é pedido em 2+ telas se mantém. Fica como evolução óbvia se outro módulo (ex: relatórios de D&I) pedir o mesmo recorte.

## Decisões de modelagem (fechadas na conversa)

1. **Janela temporal:** filtro "Ano" com default no ano corrente (2026 hoje, 2027 a partir de 01/01/2027). KPIs "no mês" sempre leem mês corrente do calendário São Paulo (não do ano filtrado).
2. **Contratação:** conta por `colaboradores.data_admissao` dentro do intervalo. Simples, robusto, não depende do status atual (pessoa que entrou e saiu no mesmo ano aparece nos dois).
3. **Rescisão:** conta por `rescisoes.data_rescisao` dentro do intervalo. `status` da rescisão não filtra (rescisão existe → saiu do time, independente de ter sido paga).
4. **Turnover anualizado:** `(rescisões YTD / headcount médio YTD) × (12 / meses decorridos)`. Headcount médio = média simples de headcount ativo no fim de cada mês decorrido do ano.
5. **Folha bruta mensal (consolidada):** soma de `folhas_pagamento.salario_base` com `status IN ('enviada','aprovada','paga')`, incluindo **todas as competências que saem no caixa do mês**: `tipo IN ('salario', 'ferias', 'decimo_terceiro_1a_parcela', 'decimo_terceiro_2a_parcela', 'decimo_terceiro_adiantamento', 'rescisao')` + ajuste de benefícios da `vw_dre_despesa_pessoal_ajustada_mensal` (parte-colaborador compõe bruto do pessoal conforme ADR 174). **CLT entra junto com PJ** — `folhas_pagamento` carrega os dois (`origem='california'` = PJ/recibo/estágio/sócio; `origem='contabilidade'` = CLT), confirmado em 2026-11 com 54 CLTs ativos / 40 com folha lançada / R$ 173k. Sem filtro de `origem` em lugar nenhum.
6. **Folha líquida mensal (consolidada):** folha bruta − `desconto_beneficios` agregado da mesma janela (mesmos tipos, mesmo filtro de status).
6a. **Badges toggle no gráfico de custo:** acima do gráfico, 4 pills clicáveis — **Salário**, **Férias**, **13º** (agrupa as 3 competências: 1ª parcela, 2ª parcela, adiantamento), **Rescisão**. Todos marcados por default. Desmarcar recalcula as linhas Bruto e Líquido do gráfico, mostrando só o subconjunto selecionado. Estado client-side (`useState`), não persiste. **Badges só afetam o gráfico** — KPIs do topo ficam consolidados sempre, pra leitura executiva comparável mês a mês não se bagunçar com toggles.
7. **Composição por empresa:** colaborador ativo contabilizado pela **empresa dominante** da alocação vigente (item com maior `percentual_regional`, empate resolvido alfabeticamente). Sem alocação vigente → "Sem empresa".
8. **Composição por regional:** mesma regra de dominância aplicada ao nível regional.
9. **Composição por área:** `colaboradores.area` (campo textual). Sem valor → "Sem área".
10. **Diversidade — qual população:** colaboradores com `status = 'ativo'` no momento da leitura. É foto, não série. Filtro de ano/empresa não afeta diversidade (sempre mostra o time atual).
11. **Diversidade — pais/mães:** `colaboradores.possui_filhos = true` conta. `null` conta como "não informado". `dependentes` fica fora do V1 (duplica informação com padrão menos consistente).
12. **Diversidade — "LGBTQIA+":** não é um bucket único; aparece decomposto em "Gênero" (cis / trans / não-binário / outro / não informou) + "Orientação sexual" (hetero / homo / bi / assexual / pan / outro / não informou). RH lê os dois juntos.
13. **Privacidade de buckets pequenos:** no agregado geral (dashboard inteiro), sem floor. Se adicionar cruzamento diversidade × empresa/regional no futuro, aí sim aplicar floor de 5. V1 não cruza.
14. **Delta mês-vs-mês dos KPIs:** compara mês corrente do calendário com o mês anterior. Se o filtro de ano não é o ano corrente, delta some.
15. **Filtro de empresa:** afeta headcount, movimento e folha. Diversidade sempre global (ponto 10).

## Como vai ficar (o quê o builder constrói)

### Rota e navegação

- Nova rota: `app/(app)/rh/dashboard/page.tsx`
- Novo card "Dashboard" na central `/rh/page.tsx`, posição 1 (antes de Contratações). Ícone `BarChart3` ou `LayoutDashboard` (lucide).
- Guard de permissão idêntico ao `/rh`.

### Barra de filtros

Chip simples em cima do PageHeader (ou logo abaixo), antes dos KPIs. Dois selects client components:
- **Ano:** últimos 3 anos + ano corrente (não precisa seletor livre).
- **Empresa:** "Todas" + lista de `empresas` ativas do tenant.

Filtros alteram URL (`?ano=2026&empresa=<uuid>`). Server component lê searchParams e refaz queries. Sem estado client complexo.

### KPIs (6 cards, grid 3x2 em desktop)

Mesmo visual de `FinanceiroCard` em `/financeiro/page.tsx`: shadow-soft, ícone em bolinha california-red/10, título, descrição curta, número grande embaixo, delta "+N" ou "−N" ao lado.

1. **Headcount ativo** — `Users` — total atual · delta vs mês passado
2. **Contratações no mês** — `UserPlus` — N · "YTD: M"
3. **Rescisões no mês** — `UserMinus` — N · "YTD: M"
4. **Turnover anualizado** — `TrendingDown` — "X,X%" · "em 12 meses"
5. **Folha bruta do mês** — `Wallet` — "R$ ..." · delta vs mês passado
6. **Folha líquida do mês** — `Receipt` — "R$ ..." · delta vs mês passado

Cada KPI é server-rendered. Sem link clicável no V1.

### Seção 1 — Movimento mês a mês

Título "MOVIMENTO 2026" com pill à esquerda.

Barras agrupadas (Recharts `BarChart`), 12 meses do ano filtrado no eixo X. Duas séries: Contratações (verde) e Rescisões (grafite). Tooltip mostra os dois números do mês. Sem drill-down.

### Seção 2 — Composição do time

Título "COMPOSIÇÃO ATUAL" com pill à esquerda.

Grid 3 colunas (desktop) de donuts (Recharts `PieChart` com buraco):
- **Por empresa** — fatias por empresa dominante da alocação vigente
- **Por regional** — fatias por regional dominante
- **Por área** — fatias por `colaboradores.area`

Cada donut mostra total ao centro e legenda ao lado com nome + N. Máximo de 8 fatias; demais agregam em "Outros".

### Seção 3 — Custo mensal

Título "CUSTO DA FOLHA" com pill à esquerda.

**Badges toggle logo abaixo do título:** `[Salário] [Férias] [13º] [Rescisão]` — pills no estilo do resto do ERP (fundo california-red/10 quando ativo, cinza quando inativo). Clicar liga/desliga. Todos ativos por default.

Linhas (Recharts `LineChart`), 12 meses do ano filtrado. Duas séries: **Bruto** (california-red) e **Líquido** (grafite), ambas recalculadas pelo subconjunto ativo das badges. Eixo Y em R$ formatado (ex: "R$ 1,2M"). Tooltip do mês mostra os dois valores.

Dado é agregado no servidor por mês × tipo (matriz `{ mes: 1..12, tipo: 'salario'|'ferias'|'decimo_terceiro'|'rescisao', bruto, liquido }`); o componente client soma no cliente conforme toggle. Nada de refetch ao clicar.

### Seção 4 — Diversidade

Título "DIVERSIDADE DO TIME" com pill à esquerda. Legenda fina abaixo: "Autodeclarado. 'Não informado' cobre quem não respondeu ou marcou 'prefiro não informar'."

Grid 2x3 ou 3x2 de blocos compactos:
- **Gênero** — donut com 5 fatias (mulher cis+trans / homem cis+trans / não-binário / outro / não informado); tooltip separa cis e trans
- **Etnia** — donut (branca / preta / parda / amarela / indígena / não informado)
- **Orientação sexual** — donut (hetero / homo / bi / outro / não informado) — "outro" agrupa assexual + pan + outro pra não pulverizar
- **PCD** — barra horizontal (sim / não / não informado)
- **Pais/mães** — barra horizontal (sim / não / não informado)
- **6ª célula vazia** ou card de resumo "% cobertura de dados demográficos"

Cada bloco com cabeçalho pequeno em caps + total no canto.

## O que fica pro builder decidir

- **Query estratégia:** uma função helper por seção (`buscarKPIs`, `buscarMovimentoMensal`, `buscarComposicao`, `buscarCustoFolha`, `buscarDiversidade`), todas disparadas em paralelo com `Promise.all` no `page.tsx`. Recomendação: cada helper devolve dado já pronto pro componente (sem transformações no JSX).
- **Agrupamento no SQL ou no Node:** pra movimento mensal, usar `SELECT date_trunc('month', data_admissao)`... no SQL via `execute_sql`-style RPC ou lendo linhas e agrupando no Node. Dado é pequeno (~500 linhas/ano) — agrupar no Node é aceitável e mais testável. Puxa pra view se virar lento.
- **Empresa dominante:** se for cálculo complexo em tempo real, criar função helper (`empresaDominante(alocacao)`) em `lib/` e reaproveitar nas 3 queries (KPI, composição, custo). Se a lista for grande, considerar um `select` com `json_agg` de alocações.
- **Dados de empresas/regionais:** o subagente viu 0 em listagem genérica porque não filtrou por `tenant_id`. As tabelas estão populadas e `colaboradores_alocacoes` tem FK pra ambas. A implementação consulta sempre filtrando o tenant ativo; se um colaborador não tem alocação vigente, cai em "Sem empresa"/"Sem regional". Dashboard sempre renderiza.
- **Paleta exata dos gráficos:** alinhar com `app/(app)/_planilha/blocos.ts` (verde para contratação, grafite para rescisão/líquido, california-red para bruto). Não escrever hex direto no JSX; importar constantes se existirem.
- **Dependência Recharts:** verificar se já está no `package.json`. Se não, instalar (`recharts`) é um passo do plano.
- **Formato de moeda:** reusar helper que o resto do ERP já usa (procurar por `formatarReal` / `formatBRL`).
- **Teste do dado real:** rodar com o tenant Agência California e conferir se os valores batem com o que o RH enxerga hoje em `/rh/colaboradores` (headcount) e `/rh/folhas` (folha do mês).

## Próximo passo

Plano de implementação — invocar `superpowers:writing-plans`.
