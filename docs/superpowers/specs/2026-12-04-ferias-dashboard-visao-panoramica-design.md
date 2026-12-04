# Férias — Dashboard ganha visão panorâmica (meses, regional, líder)

**Data:** 2026-12-04
**Status:** Design aprovado — próximo passo é o plano
**Quem pediu:** Antonio, olhando a aba Dashboard de `/rh/ferias`.
**Onde entra:** [app/(app)/rh/ferias/aba-painel.tsx](app/(app)/rh/ferias/aba-painel.tsx), abaixo das duas faixas atuais ("Precisa de ação" e "Esta semana").

## Intenção e porquê

Hoje a aba Dashboard de Férias só responde pergunta tática: "o que eu preciso fazer agora e o que acontece esta semana?". Ela não responde as três perguntas de planejamento que o RH faz todo mês:

1. **Quando as pessoas vão sair no ano?** — pra evitar aglomeração em dezembro/julho.
2. **Como está distribuído por regional?** — pra ver carga regional.
3. **Como está distribuído por líder?** — pra o RH cobrar o gestor que ainda não programou a equipe.

Essa visão existe hoje só na aba Colaboradores (lista bruta de 206 linhas) — o RH precisa filtrar/ordenar/contar manualmente. A ideia é levar o olhar panorâmico pro Dashboard, sem desmontar o que já está bom.

## Objetivos

- Três seções novas embaixo das faixas atuais, visíveis assim que o usuário chega em Dashboard.
- Programação por mês do ano vigente, agrupada em acordeão, **fechada por default** (não cresce a tela sem clique).
- Férias por regional e por líder em formato denso, visíveis sem precisar expandir nada.
- Contagem bate com a lista da aba Colaboradores — se a soma do bloco "Por líder" der 42, 42 colaboradores aparecem em Colaboradores no mesmo recorte.
- Cada agrupamento é clicável → leva pra Colaboradores já filtrado (mês X / regional Y / líder Z), mesmo padrão dos 9 cards existentes.

## Não-objetivos

- Não mexer nas faixas "Precisa de ação" e "Esta semana" — ficam idênticas.
- Não criar aba nova. Tudo mora em Dashboard.
- Não criar gráfico pesado (sem Recharts, sem SVG custom). Usa barra horizontal em CSS puro.
- Não mostrar multi-ano. Só o ano vigente (2026 neste commit, 2027 a partir de 01/01/2027).
- Não fazer timeline/Gantt visual com blocos arrastáveis. Só agrupamento por mês com lista de blocos dentro.
- Não contar lançamento em dois meses simultaneamente (ver "Mês" nas decisões).

## Anti-objetivos

- **Expandir tudo por default.** Rolar 6 telas pra chegar na próxima seção é pior que não ter.
- **Duplicar a mesma info em 3 formatos.** "Por regional" e "Por líder" devem agregar de forma distinta — não pode ser a mesma lista pintada duas vezes.
- **Query pesada sem GROUP BY no banco.** Agrupar 206 colaboradores × N lançamentos no servidor Node, não trazer tudo cru pro cliente.

## Constraints

- Performance: a aba Dashboard já faz 10 queries em paralelo. Novas queries entram na mesma `Promise.all`, não em série (regra de `docs/PERFORMANCE.md`).
- Visual: cores e espaços seguem `docs/09-identidade-visual-ui.md` e o padrão já usado em `aba-painel.tsx` (seções com título em caps, pill colorida à esquerda).
- Dado pessoal: nenhum CPF/salário aparece nestas visões. Mostra nome, função, datas de férias.
- RLS: o módulo já filtra tudo por `tenant_id` e papel (admin/rh/financeiro). Não precisa policy nova.
- **Regional não é coluna do colaborador.** Vive na alocação vigente (`colaboradores_alocacao` → itens por empresa → itens por regional). Precisa derivar.

## Approaches

Discutimos três formas de encaixar as três seções novas:

- **A) Tudo na própria aba Dashboard, abaixo de "Esta semana".** Três seções empilhadas com o mesmo padrão visual das faixas atuais. Mês = acordeão fechado; Regional e Líder = barra horizontal + tabela densa. **Escolhida.** Encaixa no espaço que sobra, mantém a hierarquia atual (KPIs em cima, panorama embaixo) e é a forma que o Antonio desenhou.
- **B) Nova aba "Programação"** entre Dashboard e Solicitações. Dashboard fica tático; aba nova vira a panorâmica. Rejeitada porque o Dashboard não está lotado — abrir aba nova pra isso é um clique a mais sem ganho real.
- **C) Grid de 2 colunas** com Regional + Líder lado a lado como widgets compactos. Rejeitada porque exigiria uma versão "compacta" e uma "completa" de cada widget, com botão "ver tudo" — complexidade sem motivo quando a tela aguenta a lista inteira.

## Decisões de modelagem (já fechadas na conversa)

1. **Janela temporal:** ano vigente (`YYYY = new Date().getFullYear()`). Em 01/01/27 vira 2027 automaticamente.
2. **Mês do lançamento:** mês da `data_inicio`. Bloco que atravessa (ex: 28/jul–10/ago) aparece **só em julho**. Decisão simples, sem contagem dupla.
3. **Status considerados:** `pendente_aprovacao`, `aprovado`, `nf_anexada`, `enviado_financeiro`, `concluido`. Exclui `rascunho` e `reprovado`.
4. **Tipo considerado:** todos os tipos de lançamento (usufruto, abono_combinado, abono_avulso). Abono avulso também é "férias programadas" no sentido do dashboard — tem data e consome saldo.
5. **`lancado_direto_por_rh = true` entra.** É férias real, só não passou por fluxo de solicitação. Contar.
6. **Regional do colaborador:** **dominante** da alocação vigente (item com maior `percentual_regional`, resolvendo empate pelo primeiro em ordem alfabética do nome da regional). Colaborador sem alocação vigente cai em grupo **"Sem regional"**. Decisão tomada pra evitar fração nas contagens; se virar problema (muitos híbridos), reavaliamos.
7. **Líder do colaborador:** `colaboradores.lider_id → profiles.id`. Colaborador sem líder cai em grupo **"Sem líder"**.

## Como vai ficar (o quê o builder constrói)

### Seção 3 — Programação por mês

Título "PROGRAMAÇÃO 2026" com pill à esquerda (cor neutra/azul).

Lista de 12 linhas colapsadas, uma por mês. Cada linha mostra:
- Nome do mês
- Contagem total de colaboradores programados naquele mês
- Mini-barra horizontal com segmento "concluído" (cinza) e "programado" (tom California/sky)
- Chevron à direita

Clicar na linha expande inline e mostra tabela densa com: colaborador (link pra `/rh/ferias/[id]`), tipo, início, fim, dias, status (pill colorida igual à aba Solicitações). Ordenação: `data_inicio` crescente.

Todas as 12 linhas começam fechadas. Estado de abertura é client-side (`useState`), não persiste entre navegações — simples por enquanto.

Meses sem lançamento aparecem desabilitados, com "0 colaboradores" em texto apagado e sem chevron (não expande).

### Seção 4 — Férias por regional

Título "POR REGIONAL" com pill à esquerda (cor neutra).

Tabela densa (não acordeão). Uma linha por regional + linha "Sem regional" (se houver). Colunas:
- Regional (nome)
- Barra horizontal mostrando a proporção da regional sobre o total (CSS, largura = `%`)
- Número absoluto de colaboradores com pelo menos um lançamento no ano vigente
- Chevron linka para `/rh/ferias?tab=colaboradores&filtro=regional:<id>`

Ordenação: contagem decrescente. No máximo 10 linhas; se mais, encolhe as menores em "+ N outras".

### Seção 5 — Férias por líder

Título "POR LÍDER" com pill à esquerda (cor neutra).

Mesma estrutura visual que "Por regional". Colunas:
- Líder (nome do profile) + função abaixo
- Barra horizontal
- Número absoluto de **subordinados** com pelo menos um lançamento no ano vigente
- Chevron linka para `/rh/ferias?tab=colaboradores&filtro=lider:<id>`

Ordenação: contagem decrescente. No máximo 15 linhas; demais em "+ N outros".

### Filtros novos na aba Colaboradores

Pra os chevrons dos blocos 4 e 5 funcionarem, a aba Colaboradores precisa aceitar `filtro=regional:<id>`, `filtro=lider:<id>` e `filtro=mes:<N>` (ou similar). A tabela atual já aceita `filtro=em_ferias_hoje` etc.; o padrão é extensível.

## O que fica pro builder decidir

- Shape exato do query (uma query com três agrupamentos vs. três queries). Recomendação: **três queries no `Promise.all`** porque cada agregação é diferente (mês da `data_inicio`, regional derivada da alocação, líder direto do colaborador). Fazer num SQL só vira CTE grande que ninguém revisa.
- **Agrupamento no banco ou no Node.** Como o dado já é um filtro pequeno (lançamentos do ano, ~500 linhas no máximo), agrupar no Node após `Promise.all` é aceitável e mais testável. Se virar lento, puxa pra view/RPC.
- Paleta exata dos segmentos da barra (concluído × programado × vencendo). Alinhar com `app/(app)/_planilha/blocos.ts` e padrão da identidade.
- Nome exato do chip de filtro na aba Colaboradores (`regional:<id>` é rascunho).
- Se a ordem dentro da seção "Por líder" deve ter o próprio nome do RH logado em destaque (líder ver o próprio time). **Decisão sugerida: não no MVP.** Se o RH logado também for líder de alguém, aparece na ordem normal.

## Próximo passo

Plano de implementação — invocar `superpowers:writing-plans`.
