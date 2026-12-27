# Handoff — Orçamentos: versão, grade de itens e formulário de projeto

Registro da implementação dos design handoffs aprovados para o módulo de Orçamentos.

**Datas:** 2026-07-27 (entregas 1–3) · 2026-07-30 (entregas 4–8) · 2026-07-31 (entrega 9) · 2026-08-03 (entrega 10) · 2026-08-06 (entrega 11) · 2026-08-07 (entregas 12 e 13) · 2026-08-11 (entrega 15) · 2026-08-12 (entrega 17) · 2026-08-17 (entrega 18)
**Origem do design:**
- Entregas 1–3: pacote `design_handoff_califa/` (`Versoes - Destaque v4.dc.html` opção 2a, `Orcamento - Edicao Inline.dc.html` opção 3b, `README.md`, `IMPLEMENTACAO.md`). A pasta fica **só na máquina local** — está no `.gitignore` por ser referência de design, não código.
- Entregas 4–5, 8 e 9: projeto Claude Design `69342d83-28d9-4bea-a8af-c99e233f5f13` (`Orcamento - Versao -final-.dc.html`, `Novo projeto.dc.html` e `Abertura de Job.dc.html`), lido via MCP `claude_design`. A Entrega 9 é a revisão do mesmo `Abertura de Job.dc.html`, relido depois de atualizado.
- Entregas 6–7: pedidos diretos do time, sem handoff de design.
- Entrega 10: slide "Título do Orçamento" enviado pelo time (2 pedidos anotados sobre print da tela da versão).
- Entrega 11: pedido direto do time sobre prints das quatro telas (lista de projetos, formulário de projeto, orçamentos do projeto, formulário de orçamento). Sem handoff de design — as decisões saíram de perguntas respondidas durante a sessão, registradas na seção 12.
- Entrega 15: projeto Claude Design `69342d83` (`Comparativo Cores - Orcamento e Job.dc.html`). Cobre orçamento e job; a parte de Jobs está na Parte IV do `HANDOFF_JOBS.md`. A regra transversal ficou em `docs/09-identidade-visual-ui.md`.
- Entregas 12 e 13: projeto Claude Design `69342d83` (`Orcamento - BV - Opcoes.dc.html`), lido via MCP `claude_design`. O design cobre três telas: a Entrega 12 fez a de Orçamentos e a 13 fechou a do job. A Entrega 13 traz quatro mudanças do time sobre o design (Confirmar com popup, fornecedor obrigatório, Realizado no lugar da rentabilidade, e BV↔PP alternando por tipo). Modelagem, ciclo de vida da situação e regras de trava saíram de perguntas respondidas durante as sessões, registradas nas seções 13 e 14.

---

## 1. Status

| Entrega | Estado |
|---|---|
| **1 — Destaque da versão mais recente** | ✅ `6738422` |
| **2 — Edição tipo planilha nos itens** | ✅ `cdb2853` |
| **3 — Alinhamento da grade, rentabilidade e card de "Totais"** | ✅ `b2003f7` + `497b8e7` |
| **4 — Recolher grupos, alinhar Totais e densificar a grade** | ✅ `8e0b674` (2026-07-30) |
| **5 — Cadastro de cidades e novos campos do projeto** | ✅ `962be97` (2026-07-30) |
| **6 — Ocultar versões não aprovadas** | ✅ `f2b882a` (2026-07-30) |
| **7 — Responsável de volta ao formulário de projeto** | ✅ `2d34b8b` (2026-07-30) |
| **8 — Abertura de job a partir da versão aprovada** | ✅ `c0dac5e` (2026-07-30) |
| **9 — Revisão do layout de abertura de job** | ✅ `ab66165` (2026-07-31) |
| **10 — Título editável inline + resumo de rentabilidade** | ✅ `75cbb22` (2026-08-03) |
| **11 — Revisão de campos de projeto e orçamento + produto padrão** | ✅ `6e6bd77` + `4a227d7` + `f664e1f` (2026-08-06) |
| **12 — BV por item · parte 1: tela de Orçamentos** | ✅ (2026-08-07) |
| **13 — BV na planilha do job + BV↔PP por tipo** | ✅ (2026-08-07) |
| **14 — Orçamento do projeto e visão agregada editável** | ✅ `2950666` (2026-08-10) |
| **15 — Cores dos blocos e faixa do agrupamento** | ✅ (2026-08-11) |
| **17 — Cidade e Regional editáveis na abertura + modal inteiro visível** | ✅ `40881a7` (2026-08-12) |
| **18 — Funil comercial nas listas, Valor do Job e GPs Responsáveis** | ✅ `d078f8a` + `63c258f` + `9018e3a` (2026-08-17) |
| **19 — Editor multi-jobs: novo no topo, orçado zerado bloqueia, categoria obrigatória** | ✅ (2026-08-17) |
| **20 — Tela da versão: grupo automático na v1, Status fora do drawer, aprovação exige orçado** | ✅ (2026-08-17) |
| **21 — Contato de cobrança na abertura do job + "Descritivo do Job"** | ✅ (2026-08-17) |

`tsc --noEmit` e `next lint` limpos em todas. Entregas 4, 5, 8 a 13
também com `next build` completo. As Entregas 8 e 10 a 13 são as únicas
com verificação de ponta a ponta contra o banco real — ver seções 9, 11,
12, 13 e 14. A Entrega 15 foi verificada no navegador, medindo as
fronteiras das colunas — ver seção 16.3.

---

## 2. Entrega 1 — destaque da versão mais recente

**Arquivo:** [`app/(app)/orcamentos/[id]/versoes/versoes-list.tsx`](app/(app)/orcamentos/[id]/versoes/versoes-list.tsx)
**Commit:** `6738422` — só visual, 1 arquivo, sem imports novos, sem mudança de dados.

A linha de maior `numero_versao` recebe:

- quadrado do número: `bg-california-red text-white shadow-brand` (as outras seguem `bg-california-red/10 text-california-red`)
- nome em `font-semibold` (as outras em `font-medium`)
- `<Badge>Mais recente</Badge>` (variant default = `bg-california-red text-white`)
- ícones Duplicar/Cancelar em `p-2.5` com `h-[18px] w-[18px]`; Abrir em `p-2.5` com `text-foreground` e seta `h-4 w-4`
- container dos ícones continua `flex items-center gap-1` — é o `gap` que iguala a distância entre os três

Verificado no DOM: v5 com os estilos de destaque, v1–v4 idênticas à produção.

---

## 3. Entrega 2 — edição tipo planilha

### Arquivos

| Arquivo | Mudança |
|---|---|
| [`itens-table.tsx`](app/(app)/orcamentos/[id]/versoes/[versaoId]/itens-table.tsx) | reescrita: célula editável, subtotais no `tfoot`, linha nova, trilha de ações |
| [`grupo-card.tsx`](app/(app)/orcamentos/[id]/versoes/[versaoId]/grupo-card.tsx) | subtotal do header removido; card sem `overflow-hidden`; header ganhou `rounded-t-2xl` |
| [`versoes/actions.ts`](app/(app)/orcamentos/[id]/versoes/actions.ts) | nova server action `atualizarCampoItem` |
| [`lib/validations/itens.ts`](lib/validations/itens.ts) | `camposItemEditaveis` + `isCampoItemEditavel` (allowlist) |
| [`[versaoId]/page.tsx`](app/(app)/orcamentos/[id]/versoes/[versaoId]/page.tsx) | `pr-12` na lista de grupos, calha para a trilha |
| `item-editor-drawer.tsx` | **apagado** (422 linhas) — nada mais o importava |

Os cinco primeiros são **um commit só**: a tabela não compila sem a action nem sem o allowlist, e o drawer só sai depois que nada o importa.

### Comportamento

- **Uma célula ativa por vez** (`{rowId, campo}` no estado). Clique transforma a célula em campo `h-7 rounded-lg border-california-red ring-2 ring-california-red/15`, preservando `text-right` e `font-mono` nas numéricas.
- `Enter` confirma · `Esc` desfaz · clicar fora grava. Sem navegação por teclado entre células (fora de escopo, fase 2).
- **Editáveis:** Item (texto), Tipo (select), Categoria (select), e os 6 numéricos — `valor_unitario_orcado`, `quantidade_orcada`, `dias_meses_orcado`, `valor_unitario_planejado`, `quantidade_planejada`, `dias_meses_planejado`.
- **Calculadas (read-only):** Total orçado, Total planejado, Rentab. Recalculam otimisticamente ao digitar, sempre na cor normal (ver decisão 7).
- **Números aceitam vírgula decimal:** `1.234,56` e `1234.56` funcionam (vírgula presente ⇒ ponto é separador de milhar).
- **Selects:** Tipo usa a lista fixa de `tipoCustoLabel`; Categoria lista as da versão com "Nenhuma" no topo, sem atalho de criar categoria. Radix não aceita `value=""`, então "Nenhuma" usa a sentinela `__nenhuma__` mapeada para `null`.
- **Subtotais no `<tfoot>`:** rótulo em `colSpan={3}`, total de Orçado sob a coluna Total (`#f1f0ec`, `border-t-2 border-t-[#282828]`), total de Planejado (`#e8f0fd`, `text-[#1e4fa3]`, `border-t-2 border-t-[#2f6fdb]`), Resultado = orçado − planejado (`emerald-50`, verde/vermelho conforme sinal). Tudo `whitespace-nowrap`.
- **"Novo item":** última linha do `<tfoot>`, **depois** do subtotal (ver decisão 6). Cria uma linha em branco na grade já em edição no campo Item.
- **Rodapé:** faixa `border-t bg-muted/40 px-6 py-3` com "Clique em qualquer célula para editar · Enter confirma · Esc desfaz".

### Decisões do time que divergem do handoff original

O `IMPLEMENTACAO.md` deixava pontos abertos ou conflitava com o mock. Resolvido assim:

1. **Coluna de ações** — o mock tinha 12 colunas, sem ações, o que eliminaria a forma de excluir item. Decisão: manter **só Remover**, posicionado **fora do frame do card**, à direita, alinhado com cada linha. Sem botão Editar.
2. **Altura de linha fixa (36px, `h-9`)** — necessária para a trilha externa alinhar sempre. Nome longo corta com `truncate` + `title` no hover.
3. **"Novo item" sem drawer** — o handoff dizia "usar o trigger do ItemEditorDrawer" *e* "a linha entra em edição". Decisão: **linha em branco na própria grade**, sem drawer. Ela vive no cliente (`draft`) e só vira registro quando a descrição é preenchida, porque o schema exige `item` não vazio. Por isso o drawer inteiro foi apagado.
4. **Subtotal do header do grupo removido** — ficava duplicado com o `tfoot`.
5. **Indicador de célula ativa ("B2 · R$ Unit.") do mock não implementado** — não estava descrito em texto e a numeração de coluna não era definida em lugar nenhum.
6. **"Novo item" fica DEPOIS do subtotal**, como última linha do `<tfoot>`. O `IMPLEMENTACAO.md` §2.2 e o mock pediam "imediatamente acima do subtotal" — o time reviu na tela e preferiu abaixo, para que o subtotal encoste nas linhas que ele soma. Implementado primeiro acima (em `cdb2853`) e movido depois. **Não reverter para cima sem novo aval.** A linha do "Novo item" leva `border-t border-border`: é ela que fecha a base da grade, deixando claro que o subtotal é a última linha da planilha e o botão está fora dela. Resultado: duas hairlines de 1px `#ebebeb` — uma sob o subtotal, outra acima da faixa de legenda.
7. **Totais não piscam mais em vermelho ao gravar.** O handoff pedia `text-california-red` nas colunas calculadas "enquanto não gravadas". Removido: a gravação é rápida, então nunca se lia como aviso — virava um piscar; e vermelho California é a cor de **erro** do sistema, então o efeito comunicava o oposto do que acontecia. O cenário que o vermelho cobria já está protegido: falha reverte o valor e mostra a faixa de erro. Vermelho na tabela hoje só significa rentabilidade/resultado negativo.

### Detalhes técnicos que importam

- **Totais são colunas `GENERATED`** no Postgres (`total_orcado`, `total_planejado`, migrations `20260724000001` e `20260728000001`). A action grava só o campo base; o banco recalcula. Nunca tentar escrever nos totais.
- **`atualizarCampoItem(itemId, campo, valor)`** — o nome do campo chega do cliente, então passa pela allowlist `camposItemEditaveis` antes do UPDATE. Sem isso seria escrita em coluna arbitrária.
- **Otimismo com auto-descarte:** `overrides` guarda o valor otimista por item/campo e um `useEffect` sobre `itens` remove cada override quando o servidor já devolveu o mesmo valor. Evita piscar valor velho e não precisa de flag de "salvando".
- **Trilha de ações:** `absolute left-full ml-2` dentro de um wrapper `relative`, irmão do container de scroll (`overflow-x-auto`) — se ficasse dentro dele, o scroll horizontal cortaria os botões. O `top` vem de medição do `tbody` via `useLayoutEffect` + `ResizeObserver`. Card perdeu `overflow-hidden`, então os cantos são arredondados por filho (`rounded-t-2xl` no header, `rounded-b-2xl` no rodapé).

---

## 3.1 Verificação feita

**Fluxo de categoria (botão "Nova categoria" → dropdown da grade): funciona.** Cadeia provada ponta a ponta:

1. `criarCategoria` insere e faz `revalidatePath`; o drawer faz `router.refresh()` no sucesso.
2. Categoria inserida no banco (201).
3. `ItensTable` recebeu `categorias: ["Logistica (teste)"]` nas props — é o array que monta as opções (`"Nenhuma"` + categorias da versão).
4. A célula renderizou o badge `variant="neutral"` com o nome, e continua clicável.

Dados de teste removidos depois.

**Edição de célula:** valor unitário gravado com vírgula decimal (`1500,50`), total e subtotal recalculados, persistido após reload. Select de Tipo abriu com as 4 opções, gravou "D · Interno" e o card de Totais migrou o valor de B para D. Total confirmado em `rgb(41,41,41)` sem classe vermelha após gravar.

**Linha nova:** um `Enter` insere exatamente 1 linha (estável após reload) — regressão do loop coberta.

**Embed novo da action:** query testada direto no PostgREST, 200 OK com o objeto aninhado.

**Checklist do `docs/PERFORMANCE.md`:** nenhum `<Link>` novo; embed é to-one de 2 campos (não é o anti-padrão de embed pesado); action começa com `requireSession()` e termina com `revalidatePath`; sem migration nova.

### Fragilidades conhecidas (aceitas)

1. **Modo `readOnly` sem teste de execução** — nenhuma versão está `aprovada`/`cancelada` no banco. Revisado estaticamente: trilha, rodapé e "Novo item" escondidos, células sem `onClick`, `tfoot` preserva os subtotais. **Testar quando existir versão aprovada.**
2. **Células não acessíveis por teclado** — `<td onClick>` sem `role`/`tabIndex`. Navegação por teclado está fora de escopo no handoff, mas na prática não há como editar sem mouse. Time decidiu não tratar agora.
3. **`router.refresh()` por célula** — cada `Enter` re-renderiza a página no servidor (necessário: os totais são `GENERATED` e o card de Totais recalcula honorários/impostos). Em digitação rápida, multiplica requests. Mitigação futura se incomodar: debounce ou atualizar só os totais.
4. **`<p>` dentro de `SelectContent`** — a mensagem "Nenhuma categoria criada nesta versão" é um nó não-`SelectItem` dentro do Viewport do Radix. Renderiza bem, mas não é o uso canônico.

### Comportamento revisado e aprovado (não alterar sem novo aval)

- **`Esc` na linha nova com Item vazio** fecha a célula e mantém a linha em branco na grade; descartar é pelo `X` da trilha. Levantado como possível inconsistência com "Esc desfaz" e **validado pelo time como correto** — `Esc` desfaz a edição da célula, não a criação da linha.

---

## 3.2 Entrega 3 — alinhamento da grade, rentabilidade e card de "Totais"

Tudo que foi feito neste ciclo, entre o último pull e o push. Duas frentes que se encaixam: a **grade de itens** ganhou alinhamento entre grupos e a coluna de rentabilidade; o **card de Totais** foi reescrito para espelhar orçado × planejado com a mesma linguagem visual. São o mesmo trabalho — a grade e o card não podem divergir.

**Arquivos:** [`itens-table.tsx`](app/(app)/orcamentos/[id]/versoes/[versaoId]/itens-table.tsx) · [`totais-card.tsx`](app/(app)/orcamentos/[id]/versoes/[versaoId]/totais-card.tsx) · [`[versaoId]/page.tsx`](app/(app)/orcamentos/[id]/versoes/[versaoId]/page.tsx)
**Commits:** `b2003f7` (grade) e `497b8e7` (card de Totais) — sem migration, sem mudança de dados, **sem query nova**.
**Origem do design do card:** `Totais da Versao.dc.html`, opção `5a`, projeto Claude Design `d509845b-dfa3-486b-ab22-c4918e449aee`.

---

### Parte A — grade de itens

#### Problema

Cada grupo renderiza sua própria `<table>`. Em layout automático, as colunas eram medidas pelo conteúdo de cada card — um grupo com item de nome curto (`teste`) gerava coluna ITEM estreita, outro com nome longo (`INFLUENCIADOR INFLIUENCIADO...`) gerava coluna larga, e os blocos ORÇADO / PLANEJADO começavam em posições diferentes entre os cards da mesma versão.

#### Solução

`table-fixed` + `<ColunasFixas />` (um `<colgroup>`) com larguras **em porcentagem**, não em px. Como todos os cards têm a mesma largura, a mesma proporção alinha todos os grupos — em qualquer versão — e a grade acompanha o container em vez de estourar.

- `LARGURA_MINIMA` (`min-w-[1060px]`) é o piso: abaixo disso o card rola na horizontal em vez de espremer as colunas de moeda.
- **Larguras em px foram tentadas primeiro e estouraram a largura do card**, empurrando o bloco de rentabilidade para fora da área visível. Não voltar para px.
- O teto de `max-w-[240px]` na coluna Item saiu — com a coluna já dimensionada pelo `colgroup`, ele só desperdiçava espaço.

Verificado por medição no DOM: nos 9 grupos da versão importada, as bordas dos três blocos ficam todas na mesma posição (`263 | 583 | 891 | 1200` a 1600px de viewport), sem scroll horizontal. A 1024px o piso entra e os 9 grupos rolam juntos, mantendo o alinhamento relativo.

#### Rentabilidade

O bloco `RESULTADO` (1 coluna) virou `RENTABILIDADE` (2 sub-colunas): `R$` e `%`. O percentual é sobre o **orçado** (`rentabilidade / orçado`).

- O cálculo **reusa `calcularTotaisPlanejados`** de [`versao-totais.ts`](lib/calculos/versao-totais.ts), via o helper local `rentabilidadeDe(orcado, planejado)` — mesma fórmula e mesma semântica de travessão do card de Totais. Uma primeira versão duplicou a regra localmente; foi trocada de propósito. **Não reintroduzir o cálculo inline** — a grade e o card de Totais não podem divergir.
- `CelulasRentabilidade` é compartilhado entre a linha existente e a linha nova (draft), que por isso não saem de sincronia.
- `colSpan` do estado vazio e do rodapé "Novo item" passaram de 12 para 13.

#### Decisão de layout (não alterar sem novo aval)

O pedido foi *"uma nova linha dentro dela com a % da rentabilidade"*. Implementado como **sub-coluna**, não como segunda linha de texto dentro da célula.

Motivo técnico, além do visual: a altura fixa de linha (`ALTURA_LINHA = h-9`, decisão 2 da Entrega 2) é o que mantém a trilha de lixeiras — que vive **fora** do frame do card — alinhada com cada linha. Empilhar duas linhas dentro da célula quebraria esse alinhamento em toda a grade.

---

### Parte B — card "Totais"

#### O que mudou

O card tinha duas colunas: subtotais por tipo de custo e composição da fatura. Passou a ter **três camadas de leitura**:

| Camada | Conteúdo |
|---|---|
| 1 — Tabela de agrupamentos | Uma linha por grupo com Orçado, Planejado, Rentab. R$ e %, fechando em "Total dos custos" |
| 2 — Fechamento do orçado | A/B/C/D → total dos custos → honorários → impostos → faturamento previsto |
| 3 — Resultado | Faturamento − impostos − custo planejado = resultado operacional; bloco "Composto por" (honorários + rentabilidade); resultado geral = operacional ÷ faturamento, em destaque |

As fórmulas de honorários, imposto (gross-up) e faturamento não mudaram — continuam vindo de `calcularTotaisVersao`. O que a Entrega 4 acrescenta é a leitura por agrupamento e o fechamento em resultado.

#### Decisões que divergem do mock (não alterar sem novo aval)

1. **Sem planejado lançado, resultado operacional e resultado geral mostram travessão.** O mock assume planejado preenchido. Seguir o mock ao pé da letra daria `faturamento − impostos − 0`, que numa versão recém-criada lê como lucro de ~84% — número inflado que não existe. O `%` por grupo segue a convenção que a grade já usava: `—` quando o grupo não tem planejado.
2. **No bloco "Composto por", os dois valores ficam em preto** (pedido do time, 28/07): as duas parcelas do resultado operacional se leem juntas. Prejuízo (`rentabilidade < 0`) continua em `text-california-red` — preto sempre esconderia perda.
3. **A linha de honorários exibe a taxa configurada da versão** (`percentual_honorarios`), no mesmo formato da rentabilidade: `R$ 520,00 · 13,0%`. É a mesma taxa que aparece em "Honorários (13%)" na coluna da esquerda — **não** é honorários ÷ faturamento.

#### Detalhes técnicos que importam

- **As bandas de cor são as mesmas da grade de itens** (`#f1f0ec`/`#282828` no orçado, `#e8f0fd`/`#2f6fdb` no planejado, emerald na rentabilidade). É o ponto do design: a vista de Totais tem que "rimar" com a tela de edição. Mexeu na cor de um, mexa no outro.
- **`agruparPorGrupo` monta um `Map` numa passada só** pelos itens, em vez de um `filter` por grupo — a lista pode ter centenas de linhas (ver seção 4: uma versão chegou a 5.887).
- O cálculo de rentabilidade por grupo **reusa `calcularTotaisPlanejados`** de [`versao-totais.ts`](lib/calculos/versao-totais.ts), o mesmo helper da grade. Card, grade e export não podem divergir.

#### Verificação feita

Medido no DOM com dados reais do ORC-0001 (3 grupos, honorários 12%, imposto 19,54%):

- honorários `112.050 × 12% = R$ 13.446,00` (C e D zerados) · imposto gross-up `R$ 11.048,87` · faturamento `R$ 136.544,87`
- resultado operacional `136.544,87 − 11.048,87 − 104.600 = R$ 20.896,00`, que fecha com honorários + rentabilidade (`13.446 + 7.450`)
- resultado geral `20.896 ÷ 136.544,87 = 15,3%`

Cores computadas conferidas contra o spec do design: `#f1f0ec`, `#e8f0fd`/`#1e4fa3`, `#ecfdf5`/`#047857`/`#a7f3d0`. Após o pedido de preto no "Composto por", as duas linhas voltaram medidas em `rgb(41,41,41)`.

`tsc --noEmit` e `next lint` limpos — inclusive depois de integrar a Fase G' do Antonio (catálogo global de categorias), que mexeu no mesmo `page.tsx`.

**Sem screenshot:** a aba do preview ficou com `visibilityState: hidden` na sessão e as capturas saíam em branco. A verificação foi por DOM e computed styles.

---

## 4. Incidente: 5.887 itens de lixo em produção

**O que aconteceu.** Durante a verificação da linha "Novo item", `persistirDraft` era chamada **dentro do updater do `setDraft`** — setState durante render. O React reexecuta o updater, e cada reexecução disparava outro `adicionarItem`. O loop inseriu **5.887** itens `Diretor de arte` no grupo Equipe da v5 do ORC-0001, no Supabase de produção.

**Por que passou desapercebido no começo.** A tela mostrava "1000 itens" porque o PostgREST limita a listagem a 1000 linhas. O volume real só apareceu contando com `Prefer: count=exact` e lendo o header `content-range`.

**Correção.** Chamada movida para fora do updater + trava de reentrância (`persistindoRef`). Validado: um `Enter` insere exatamente 1 linha, estável após reload.

**Limpeza.** Feita via API REST com a `SUPABASE_SERVICE_ROLE_KEY`, com dry-run, filtro exato (`versao_orcamento_id` + descrição) e teto de segurança. Resultado conferido: 0 ocorrências das descrições no banco inteiro, contagem por versão de volta ao original (v1: 0 · v2: 2 · v3: 44 · v4: 44 · v5: 2), e o item `teste` revertido para `B` / R$ 1.221,00.

**Lição que vale para o projeto.** `.env.local` aponta para o Supabase **de produção** (`avlwxyknvhlzvnysbzrg`); não existe stack local. Rodar `next dev` já é mexer no banco real. Qualquer teste de **escrita** — criar, editar, remover — grava em produção. Vale abrir um projeto Supabase separado para desenvolvimento; as migrations em `supabase/migrations/` recriam o schema inteiro.

---

## 5. Entrega 4 — recolher grupos, alinhar Totais, densificar a grade

**2026-07-30** · commit `8e0b674` · design `Orcamento - Versao -final-.dc.html`.

- Recolher/expandir por grupo: chevron no header + badge "N itens ocultos". Recolhido esconde linhas, "Novo item" e trilha de ações; **subtotal e cabeçalho de colunas continuam visíveis**.
- Botão global "Recolher todos"/"Expandir todos" à esquerda, abaixo da contagem de grupos (o design o punha ao lado de "Novo grupo" — posição mudada a pedido do time).
- Rótulo segue "tem algum aberto?" — o design tem um grupo só e não resolvia estado misto. Sem persistência: recarregar volta tudo a aberto.
- Estado guarda quem está **fechado**, não quem está aberto — grupo novo nasce aberto sem precisar de sincronização quando a lista muda.
- `ColunasFixas` + `LARGURA_MINIMA` extraídos para `grade-colunas.tsx`, **sem `"use client"`**: a tabela de itens é client e o card de Totais é server.
- Card de Totais passa de 5 para as mesmas 13 colunas da grade e entra na calha `pr-12` junto com os grupos — sem isso fica 48px mais largo e as colunas não alinham, mesmo com `colgroup` igual.
- Altura da linha 36px → 28px (`h-7`). O design pedia 25px; 28 é o menor valor que comporta o botão da trilha (26px) e mantém o alvo de clique acima do mínimo de 24px da WCAG 2.5.8. Campo inline 28 → 26px.
- Subtotal do grupo `py-3` → `py-1.5` (46px → 34px).
- Badge de Tipo não é mais cortado: célula 12 → 8px, badge 10 → 6px. `CelulaSelect` aplica `px-3` **antes** de `tdClassName` — com `tailwind-merge` a última classe vence.
- Planejado espelha o Orçado: linha nova nasce `0,00 · 1 · 1` e zero exibe `R$ 0,00` em vez de travessão em todas as linhas, senão o campo mudaria de cara ao ser salvo. `vazioComoTraco` removida (ficou sem chamador). Efeito colateral aceito: itens antigos sem planejamento perdem o sinal de "ainda não planejado".
- Divergência do design: a dica "Clique em qualquer célula" some com o grupo recolhido — ali apontaria para uma grade ausente.

---

## 6. Entrega 5 — cadastro de cidades e novos campos do projeto

**2026-07-30** · commit `962be97` · design `Novo projeto.dc.html` · migration `20260730000003_cidades_e_campos_projeto.sql`.

- Nova tabela `cidades` no mesmo padrão de `regionais`: RLS por `is_tenant_member`, grants para `authenticated`, único `(tenant_id, lower(nome))`, trigger de `updated_at`, sem DELETE (soft-delete via `ativo`). CRUD em `/cadastros/cidades`.
- Seed só com Salvador e São Paulo — carga completa fica para task futura.
- `projetos` ganha `regional_id`, `cidade_id`, `data_fim_prevista`, `descricao`, mais índices nas FKs e CHECKs de `data_fim >= data_inicio` e `descricao <= 600`.
- **Colunas nullable de propósito:** já existem projetos gravados e um NOT NULL exigiria backfill. A obrigatoriedade (Regional, Cidade, Final previsto, Categoria) vive só no Zod.
- Em `jobs` cidade é texto livre; no projeto virou FK — padronizar o dado antes de a base crescer. `regional_id` e `data_fim_prevista` já existiam em `jobs` e agora sobem para o projeto.
- Formulário: Nome em linha inteira; Cliente/Regional, Cidade/Categoria e Início/Final em duas colunas; Descrição opcional com contador que só aparece ao digitar. Categoria perde a opção "Sem categoria".
- ⚠️ **2026-09-03: a Descrição virou obrigatória** (decisão 043), no criar e no editar. A coluna segue nullable — os 12 projetos gravados sem descrição só salvam depois de ganhar uma.
- ⚠️ **2026-09-04: a Descrição se lê na lista** (decisão 051). Na lista de
  projetos, um ícone ao lado do Nome abre a descrição num **cartão ancorado**
  sobre a tabela — a lista não muda de tamanho. Fecha com clique fora, X ou
  `Esc`; o clique dentro NÃO fecha, para dar para copiar o texto. Projeto sem
  descrição (12 dos 19) fica com o **ícone apagado**. A busca **não** passou a
  olhar a descrição — segue em código, nome, campanha e cliente (decisão do
  Tiago, 04/09). Componente: `components/ui/descritivo-popover.tsx`.
- **Campanha** sai da tela; coluna e dados preservados (a busca da lista ainda casa por campanha).
- **Responsável** sai da tela e passa a ser o usuário logado; rótulo vira "Criado por" na lista, no detalhe e no filtro. A coluna continua `responsavel_id` — renomear colidiria com o `created_by` existente. `profiles.id` **é** o id do `auth.users`, então o mesmo valor serve às duas.
- ⚠️ **`campanha` seria zerada em toda edição.** Campo opcional no Zod não basta: o `transform` devolve `null` para entrada ausente, então a chave entra no `UPDATE`. `atualizarProjeto` remove a chave quando o form não a envia. Vale para qualquer campo que saia de um form compartilhado entre criar e editar.
- ⚠️ **Select do Radix monta um `<select required>` nativo escondido** — o navegador barra o envio com "Please select an item in the list." antes das mensagens do Zod chegarem. Sem `required` nos Selects, a validação do servidor chega à tela em português; Zod e CHECKs continuam garantindo a regra.
- Migration aplicada via Supabase Management API com o PAT do `mcp.json`.

---

## 7. Entrega 6 — ocultar versões não aprovadas

**2026-07-30** · commit `f2b882a` · pedido direto do time, sem handoff de design.

**Arquivo:** [`versoes-list.tsx`](app/(app)/orcamentos/[projetoId]/[orcId]/versoes/versoes-list.tsx) — só visual, 1 arquivo, sem mudança de dados.

- Com uma versão aprovada, as demais viram histórico: a lista mostra só a aprovada e um botão discreto no rodapé revela as outras sob demanda.
- **O gatilho é existir versão com status `aprovada` na lista**, não o status do orçamento — decisão do time. Assim que qualquer versão é aprovada, as demais somem.
- Botão só aparece quando há aprovada **e** há o que esconder. Colapsado lê "Mostrar as outras N versões"; expandido, "Ocultar as outras versões".
- **Sem persistência:** o estado é só da sessão do componente. Recarregar volta a ocultar — decisão do time, para toda visita começar limpa.
- O badge "Mais recente" segue calculado sobre **todas** as versões, não só as visíveis. Se alguém criar uma v6 depois de aprovar a v5, o estado colapsado mostra a v5 **sem** o badge, sinalizando que existe algo mais novo escondido.
- Sem versão aprovada nada muda: a lista se comporta como antes e o botão não aparece.

---

## 8. Entrega 7 — Responsável de volta ao formulário de projeto

**2026-07-30** · commit `2d34b8b` · **reverte parcialmente a Entrega 5**.

- A Entrega 5 tirou o campo da tela e passou a preenchê-lo com o usuário logado, exibindo-o como "Criado por". Revertido: quem responde pelo projeto nem sempre é quem o cadastrou, e `created_by` já registra o criador.
- Select "Responsável" volta **ao lado de "Nome do projeto"**, que deixa de ocupar a linha inteira e passa a meia largura.
- `responsavel_id` volta ao `projetoSchema` como uuid obrigatório e ao `extractInput`. `criarProjeto` para de sobrescrever com `session.profile.id`. `atualizarProjeto` **agora grava alterações do campo** — antes ele nem chegava ao payload.
- Rótulos revertidos nos três lugares: coluna "Criado por" → "Responsável", filtro "Todos os criadores" → "Todos responsáveis", detalhe do projeto "Criado por:" → "Responsável:".
- ⚠️ **Não houve renomeação no banco em nenhum momento.** A coluna sempre foi `projetos.responsavel_id` — a Entrega 5 mudou apenas rótulos de UI. A premissa inicial de que o Supabase teria renomeado o campo para "Criado por" estava incorreta.

---

## 9. Entrega 8 — abertura de job a partir da versão aprovada

**2026-07-30** · commit `c0dac5e` · design `Abertura de Job.dc.html` · migration `20260730000004_produtos_cliente_e_faturamento_job.sql`.

Aprovar versão e abrir job passam a viver na tela da **versão**, num fluxo de três pop-ups: confirmar aprovação → formulário do job → confirmar envio.

### Banco

- **`cliente_produtos`** no padrão de `regionais`/`cidades` (RLS por `is_tenant_member`, grants para `authenticated`, soft-delete via `ativo`, sem DELETE), com uma diferença: **o escopo é o CLIENTE, não o tenant**. Cada cliente tem sua lista, gerenciada dentro da tela dele. Únicos por `(cliente_id, lower(nome))` e `(cliente_id, codigo)`.
- Código `PRD-NN` é sequencial **por cliente** e gerado na action, não no banco: a numeração é cosmética e um trigger de sequência por cliente custaria mais do que entrega. O unique index captura corrida.
- **`jobs.data_prevista_faturamento`** nullable de propósito — já existem jobs gravados e um NOT NULL exigiria backfill. A obrigatoriedade vive no Zod.

### Interface

- `<FluxoAbertura>` orquestra a barra `sticky bottom-0` com 3 estados (rascunho / aprovada / enviada) e os três pop-ups.
- `<BannersEstado>` fica **fora** dele: os banners vão entre o cabeçalho e os totais, e o `sticky bottom-0` exige ser o último filho da página. Foi corrigido na verificação — a primeira versão renderizava os banners abaixo do card de Totais.
- Barra afinada a pedido do time depois da entrega: `py-4` → `py-2`, botões de `px-5 py-3`/14px-bold para `px-4 py-2`/13px-semibold. Altura 67px → **53px**, botão 48px → 36px. As duas linhas de texto somam 34px, então 53px é praticamente o piso sem cortar informação do design.
- **Cidade usa busca server-side** (`ilike` + limit 30), não filtro no cliente: o cadastro foi desenhado para receber a lista completa do IBGE. Formato combinado com o time: **`Salvador-BA` num campo só**, sem coluna `uf` — assim o índice único `(tenant_id, lower(nome))` continua valendo mesmo com nomes repetidos entre estados, e a carga futura é só um INSERT.
- Card "Produtos" em `/clientes/[id]`, abaixo do formulário, no padrão de Cadastros › Regionais.
- "Aprovar versão" saiu do cabeçalho e vive na barra; `<AprovacaoActions>` ficou só com "Cancelar aprovação".

### Regras que não dependem do frontend

- **`valor_total` é recalculado** dos itens da versão via `calcularTotaisVersao`, nunca vem do formulário.
- **Produto e cidade são revalidados** contra o cliente e o tenant — não basta serem uuid válido.
- **Hierarquia decidida no servidor, sem seletor na tela:** primeiro job do projeto vira principal, os seguintes viram sub-job dele. Decisão do time — o projeto é o guarda-chuva e cada orçamento aprovado abre um job debaixo dele. Trocar o principal continua na tela do job.
- Nome e datas informados no modal são gravados **também no orçamento**, como o modal avisa.

### Remoções

- `<CriarJobDrawer>` da tela do orçamento foi removido — caminho único agora é pela versão. A tela perdeu 2 queries (`regionais` e `listActiveMembers`) que só ele usava.
- ⚠️ **`criarJob` ficou órfã** em `app/(app)/jobs/actions.ts`. Server action exportada continua sendo endpoint chamável mesmo sem UI, e ela permite criar job pulando produto e data de faturamento. Não é buraco de segurança (valida sessão, tenant e orçamento aprovado), mas é de qualidade de dado. Remoção em task própria, depois do fluxo validado.
- `ConfirmDialog` ganha `pr-6` no título: sem isso, título longo passa por baixo do botão de fechar, que é absoluto no canto. Afeta todos os diálogos do sistema.

### Verificação de ponta a ponta (2026-07-30)

Única entrega com prova contra o banco real, não só build limpo:

| Etapa | Resultado |
|---|---|
| Migration | `cliente_produtos` com 9 colunas, 3 policies, 6 índices; INSERT liberado para `authenticated` |
| Advisors de segurança | 10 avisos, **todos pré-existentes** — nenhum da tabela nova |
| Cadastro de produto | `PRD-01 · Ativação de marca` |
| Aprovar versão | v1 → `aprovada`, barra troca de estado |
| Busca de cidade | "salv" → Salvador, vindo do servidor |
| Envio | **JOB-0003**, orçamento → `job_criado` |
| `valor_total` | R$ 25.503,36, igual ao faturamento previsto |
| `job_pai_id` | preenchido — nasceu como sub-job do JOB-0001 |
| Auditoria | `job.enviado_para_abertura` com `valor_total`, `versao_id` e `job_pai_id` |
| Fila do financeiro | JOB-0003 listado com Aprovar/Rejeitar |

⚠️ O job gravou `Salvador`, não `Salvador-BA` — é o que está no cadastro hoje. Reconciliar quando a lista do IBGE for carregada.

### Nota de infraestrutura

O MCP do Supabase não carregava porque o arquivo na raiz se chamava `mcp.json`; o Claude Code lê `.mcp.json`, **com ponto**. Renomeado nesta sessão. O `.gitignore` já cobria os dois nomes, então o token nunca esteve versionado por esse caminho.

---

## 10. Entrega 9 — revisão do layout de abertura de job

**2026-07-31** · commit `ab66165` · design `Abertura de Job.dc.html` (relido após atualização) · migration `20260731000001_job_observacoes.sql`.

Revisão do fluxo entregue na Entrega 8. Três frentes: layout do formulário, campo novo de Observações e preservação do preenchimento.

### Formulário em 3 colunas

- Linha de identificação nova, toda travada: **Projeto**, **Código do projeto**, **Código do job**.
- Nome do Job ocupa 2 colunas ao lado de Cliente; depois Produto/Cidade/Regional, as três datas, e Responsável ao lado do box de Valor total.
- Textos de apoio encurtados. O aviso sob as datas (*"Alteração é replicada no orçamento"*) saiu — a informação já vive no subtítulo do cabeçalho, e o design a removeu.
- Diálogo em `sm:max-w-5xl`. ⚠️ A regra de larguras de `docs/09-identidade-visual-ui.md` **proíbe** `max-w-5xl`, mas ela vale para container de **página**; um modal não é página. Registrado aqui para não virar discussão depois.
- Helper `<Campo>` interno (rótulo + campo + linha de apoio que vira mensagem de erro) — evita repetir a mesma estrutura 12 vezes.

### Campo Observações (novo)

- Coluna `jobs.observacoes` com CHECK de **500**, alinhado ao contador `contadorObsFixo` do handoff e ao `OBSERVACOES_MAX` do Zod. Nasceu com 1000 e foi corrigido para 500 na mesma sessão (migration `job_observacoes_limite_500` no remoto; o arquivo versionado já nasce com 500).
- ⚠️ **Grava mas ainda NÃO é exibido em lugar nenhum.** Decisão do time em 31/07/2026: a leitura entra quando a tela de abertura do financeiro for refinada. Há comentário na action registrando isso — não é bug.
- Não é editável depois da abertura, também por decisão do time.

### Confirmação de envio vira componente próprio

- `<ConfirmarEnvioModal>` substitui o `ConfirmDialog` genérico: o handoff pede ícone de envio em círculo vermelho, botão de confirmar vermelho com check e card de resumo. O componente compartilhado não faz essa combinação sem virar canivete de props.
- Linha **Projeto** nova no resumo (`nome · código`).
- Observações aparecem **para conferência, travadas** — o pop-up não edita nada. Verificado no DOM: zero `input`/`textarea` dentro do diálogo. Vazio mostra travessão, contador em `0/500`.
- ⚠️ Divergência deliberada do design: o texto de apoio *"Ainda dá para completar — o texto é salvo junto com o envio."* virou *"Para alterar, use 'Voltar e revisar'."*. A frase original ficou falsa quando o campo travou. Aprovado pelo time.

### "Voltar e revisar" preserva o formulário

- O estado do formulário subiu para `<FluxoAbertura>`; `<EnviarJobModal>` virou controlado.
- **A causa do bug:** o `useEffect` do modal resetava tudo a cada `open`, e voltar da confirmação disparava `open` de novo. Reabrir agora só limpa o realce de "faltou preencher".
- Fechar de vez (Cancelar / X / Esc) continua limpando — desistir tem que ser previsível.
- Verificado nos dois sentidos: texto escrito no formulário aparece na confirmação, e o preenchimento sobrevive ao "Voltar e revisar".

### Nota de integração

O commit remoto `0c8c474` (TruncateTooltip) tocou `enviar-job-modal.tsx` em paralelo à reescrita. O rebase juntou os dois: o `TruncateTooltip` sobreviveu dentro do componente `Travado` novo. `tsc`, lint e build revalidados **depois** do rebase, não antes.

---

## 11. Entrega 10 — título editável inline e resumo de rentabilidade

**2026-08-03** · commit `75cbb22` · slide "Título do Orçamento" (dois pedidos anotados sobre print da tela da versão) · sem migration.

Tela alvo: `/orcamentos/[projetoId]/[orcId]/versoes/[versaoId]`.

### Pedido 1 — clicar no nome e editar ali mesmo

**Arquivo novo:** [`versao-titulo-inline.tsx`](app/(app)/orcamentos/[projetoId]/[orcId]/versoes/[versaoId]/versao-titulo-inline.tsx)

- O `<h1>` virou botão: clique abre o campo no lugar. Lápis aparece no hover, ✓ salva, ✕ e `Esc` cancelam. O `<h1>` continua envolvendo o botão — a heading não sai da árvore de acessibilidade.
- **Não criou server action nova.** Reaproveita `atualizarVersao` com um `FormData` que leva só `nome`: o `extractVersaoPartial` já preserva os campos ausentes. Auditoria (`versao_orcamento.editada`) e os dois `revalidatePath` continuam idênticos ao caminho do drawer.
- Nome vazio grava `null` e o título cai no fallback `Versão N` — comportamento que já existia no drawer, não é regressão.
- **O botão "Editar" fica.** O pedido dizia "ao invés de editar", mas o drawer é o único caminho para moeda, câmbio, honorários, impostos e status. Decisão confirmada com o time antes de codar.
- Versão **aprovada** não abre o campo: renderiza texto puro com o mesmo `title` de motivo do botão "Editar". A action já barrava no servidor — a UI só deixou de oferecer.
- ⚠️ **O campo se dimensiona pelo texto** (span medidor invisível dividindo a célula do grid + `size={1}` + `min-w-0` no input). Não troque por largura fixa: com `w-[30rem]` o input empurrava o resumo de rentabilidade para a linha de baixo só por entrar em modo de edição. O `size={1}` é o que impede o input de ditar a largura da coluna do grid — sem ele o medidor não tem efeito.

### Pedido 2 — resumo de receita × custos ao lado do título

**Arquivo novo:** [`resumo-rentabilidade.tsx`](app/(app)/orcamentos/[projetoId]/[orcId]/versoes/[versaoId]/resumo-rentabilidade.tsx) (server component, sem estado)

Três números ancorados à direita do título: **Faturamento previsto · Custo planejado · Resultado geral (%)**.

- "Custos" = **planejado**, escolha do time. Vale registrar o porquê: com custo **orçado**, `faturamento − impostos − custos` dá exatamente os honorários, então a rentabilidade não seria informação nova. É a mesma razão pela qual o card de Totais já calculava o resultado sobre o planejado.
- Sem planejado lançado: travessão + legenda "sem planejado". Mesma regra do card de Totais, que se recusa a transformar faturamento inteiro em lucro.
- Faturamento em preto (`text-foreground`) e não em vermelho — ajuste pedido pelo time depois da primeira versão. Só o resultado geral tem cor semântica (verde/vermelho pelo sinal).
- **Não é sticky**, por decisão do time: rola junto com o cabeçalho.

⚠️ **2026-09-04 (decisão 047): o bloco do meio virou "Resultado Op.
(Planejado)".** Ele mostra agora o **resultado operacional em R$** —
`valorJob − imposto − (planejado − BV líquido)` — no lugar do custo
planejado, com verde/vermelho pelo sinal. Os outros dois blocos não
mudaram. O rótulo diz **(Planejado)** e não "(Orçado)" justamente pela
razão registrada dois itens acima: com custo orçado a conta daria os
honorários, e não seria informação nova. A prop `custoPlanejado` do
componente virou `resultadoOperacional: number | null`; os dois
chamadores (`[orcId]/page.tsx` e `agregado/editor-agregado.tsx`) passaram
a desestruturar os dois campos de `calcularResultadoOperacional`. O KPI
"Custo planejado" do rascunho multi-jobs (`multi/editor-multi-jobs.tsx`)
mudou junto, para as duas telas não divergirem.

⚠️ **2026-09-04, mesmo dia: o terceiro bloco virou "Rentab."** Era
"Resultado geral" desde o commit `75cbb22`, enquanto o resumo do job
fecha a linha com "rentab." — mesmo número, dois nomes. Instrução do
Tiago: unificar no termo que a produção já lê nas planilhas. Vale para
este resumo e para o KPI do rascunho multi-jobs. **Só o rótulo** — a prop
`resultadoGeral` e a conta não mudaram. "Resultado geral" **fica** no
card de Totais, no `painel-resultado.tsx` e na `legenda-fechamento.tsx`,
que define o termo: ali é a última linha de uma conta auditável, com nome
fixado na decisão 003, não um resumo de canto.

### Fonte única do cálculo

`calcularResultadoOperacional(faturamento, imposto, custoPlanejado)` entrou em [`lib/calculos/versao-totais.ts`](lib/calculos/versao-totais.ts) e o card de Totais passou a consumi-la no lugar do cálculo inline. Duas telas mostrando o mesmo resultado por fórmulas duplicadas é divergência esperando para acontecer. Retorna `null` nos dois campos quando `custoPlanejado <= 0`.

### Layout do cabeçalho

O grupo do título virou `flex-1 min-w-0` e o resumo ficou ancorado à direita. Quem cede espaço para nome longo é o grupo do título, que quebra dentro da própria coluna — sem isso, um nome comprido derrubava o resumo para a linha de baixo.

### Verificação (2026-08-03)

`tsc --noEmit`, `next lint` e `rm -rf .next && npm run build` limpos (o único warning de lint é o pré-existente de `combobox.tsx`). No navegador, contra o banco real:

- **Números batem com o card de Totais** na mesma tela: R$ 18.514,73 / R$ 12.000,00 / 19,9%.
- **Rascunho:** título renomeado de ponta a ponta (persistiu no banco, `router.refresh()` propagou) e restaurado ao nome original.
- **Aprovada:** título é texto puro, sem botão.
- **Sem planejado:** versão v3 "TESTE IMPORTAÇÃO PLANILHA" (44 itens, planejado zerado) mostra travessão e "sem planejado".
- Sem erros de console. Conferido também a 768px de largura: resumo se mantém à direita, título e botões quebram embaixo.

⚠️ Como toda sessão deste projeto, o `next dev` escreveu **direto em produção** (ver item 5 dos próximos passos). O rename de teste foi feito na versão v1 do projeto TESTE-0001/26-01 e desfeito na sequência.

---

## 12. Entrega 11 — revisão de campos de projeto e orçamento + produto padrão

**2026-08-06** · commits `6e6bd77` (campos), `4a227d7` (produto na criação do cliente) e `f664e1f` (produto padrão protegido) · pedido direto do time sobre prints das telas · 7 migrations.

Duas frentes na mesma sessão. A primeira reorganiza o que cada nível
guarda: o **projeto** virou o guarda-chuva da iniciativa (produto, várias
regionais, vários responsáveis) e o **orçamento** passou a carregar a
praça e os responsáveis da peça (regional, cidade, GP, produtor). A
segunda garante que todo cliente tenha um produto — sem isso a primeira
frente trancaria a criação de projeto.

### 12.1 Migrations

| Arquivo | O que faz |
|---|---|
| `20260806000001_projeto_multi_regional_responsavel_produto.sql` | `projeto_regionais` e `projeto_responsaveis` (N:N, RLS, backfill) + `projetos.produto_id` |
| `20260806000002_orcamento_regional_cidade_responsaveis.sql` | `orcamentos.regional_id/cidade_id/gp_responsavel_id/produtor_id` + `jobs.produtor_id` |
| `20260806000003_categorias_dominio_servico_e_orcamento.sql` | remapeia e **apaga** as categorias que saíram |
| `20260806000004_produto_padrao_por_cliente.sql` | produto homônimo para cliente sem nenhum produto |
| `20260806000005_produto_padrao_protegido.sql` | `cliente_produtos.padrao` + backfill universal + trigger de proteção |
| `20260806000006_backfill_produto_nos_projetos.sql` | projetos antigos recebem o produto padrão do seu cliente |

**As colunas `projetos.regional_id` e `projetos.responsavel_id` continuam
existindo e são gravadas com o primeiro item de cada lista.**
`responsavel_id` é `NOT NULL` e tem leitores fora deste fluxo — derrubar
a coluna era mudança maior do que a entrega pedia. A fonte-verdade da UI
são as tabelas de vínculo; as colunas são compatibilidade, e os
`comment on column` no banco dizem isso.

`projetos.cidade_id` virou legado: saiu do formulário (Cidade desceu para
o orçamento) mas a coluna e os dados gravados continuam.

### 12.2 Lista de Projetos & Orçamentos

**Arquivos:** [`page.tsx`](app/(app)/orcamentos/page.tsx) · [`projetos-list.tsx`](app/(app)/orcamentos/projetos-list.tsx)

- Filtros passaram a ser **Clientes · Produto · Regional · Ano · Status**. Saíram Responsáveis e Empresas — e com eles as chamadas `listActiveMembers`/`listEmpresasAtivas` da página.
- Colunas: saíram **Empresa** e **Responsável**, entraram **Produto** e **Regional**. "Categoria" virou **Serviço**.
- **As opções de Produto, Regional e Ano saem dos próprios projetos carregados**, num `useMemo`, não de query nova. O dropdown só oferece o que de fato filtra alguma linha e a página não paga ida extra ao banco.
- **Ano = ano de `data_inicio_prevista`** — o mesmo que numera o código do projeto.
- Regionais do projeto vêm em **query própria** (`projeto_regionais` com embed de `regionais`), dentro do mesmo `Promise.all` da contagem de orçamentos. Embed na listagem devolveria a linha do projeto repetida por regional.
- Na coluna Regional, a primeira aparece inteira e as demais viram `+N` com `title` completo — coluna com 3 regionais estourava a linha.

### 12.3 Formulário de projeto

**Arquivos:** [`projeto-form.tsx`](app/(app)/orcamentos/projeto-form.tsx) · [`actions.ts`](app/(app)/orcamentos/actions.ts) · [`multi-select.tsx`](components/ui/multi-select.tsx) (novo)

- **Cidade saiu**, **Produto entrou** (obrigatório), **Regional e Responsável viraram múltiplos**, **Categoria virou Serviço**.
- Serviço agora oferece **Ativação · Always On · Fee · Interno**.
- O `MultiSelect` novo segue o visual do `Combobox` que já existia: chips removíveis dentro do gatilho, busca só quando passa de 8 opções. **A ordem de seleção importa** — o primeiro item alimenta as colunas de compatibilidade.
- O formulário posta `responsavel_ids`/`regional_ids` como chave repetida e a action lê com `getAll`, que preserva a ordem.
- **A lista de produtos chega inteira e é filtrada no cliente** conforme o cliente escolhido. `cliente_produtos` é cadastro pequeno; um round-trip a cada troca de cliente não se pagaria. Trocar de cliente zera o produto selecionado.
- A action confere **no servidor** que o produto pertence ao cliente e que as regionais existem e estão ativas — a FK só garante que o id existe em `cliente_produtos`/`regionais`, não a que cliente pertence.
- `sincronizarVinculos` apaga e reinsere os vínculos. O conjunto é pequeno; um diff não pagaria a complexidade.

### 12.4 Orçamentos do projeto

**Arquivos:** [`orcamentos-list.tsx`](app/(app)/orcamentos/[projetoId]/orcamentos-list.tsx) · [`orcamento-form.tsx`](app/(app)/orcamentos/[projetoId]/orcamento-form.tsx) · [`actions.ts`](app/(app)/orcamentos/[projetoId]/actions.ts)

- Tabela ganhou **Início previsto**, antes de Fim previsto.
- Formulário ganhou **Regional · Cidade · GP Responsável · Produtor Responsável**, os quatro obrigatórios (no Zod; nullable no banco por causa dos 9 orçamentos que já existiam).
- **Regional oferece só as regionais do projeto. GP oferece só os responsáveis do projeto.** Produtor oferece todos os membros ativos — decisão do time: enquanto o papel de produção não estiver modelado, não dá para restringir.
- `assertRegionalEGpDoProjeto` refaz essa checagem **no servidor**. O formulário já mostra só o permitido, mas quem posta o form pode mandar outra coisa, e a FK não cobre o vínculo com o projeto.
- Categoria do orçamento agora oferece **Ativação · Extra · Influencer · Conteúdo**.

### 12.5 Categorias: por que apagar e não inativar

O time pediu **exclusão**, não soft-delete. As FKs são `on delete restrict`,
então a migration remapeia antes de apagar, no de-para que o time definiu:

| Escopo | Saiu | Virou |
|---|---|---|
| projeto | Evento (1 projeto) | Ativação |
| orçamento | Always On (2 orçamentos) | Ativação |
| orçamento | Evento (2 orçamentos) | Ativação |

Campanha, Projeto proprietário e Mídia saíram sem uso. Se sobrar alguma
referência não prevista, o `restrict` faz o DELETE falhar e a migration
para — melhor do que apagar às cegas.

⚠️ **"Always On" saiu do escopo orçamento e entrou no escopo projeto.**
São linhas diferentes (a unicidade é por tenant + escopo + nome), não há
movimentação de registro entre escopos.

### 12.6 Abertura de job: os campos herdados

**Arquivos:** [`enviar-job-modal.tsx`](app/(app)/orcamentos/[projetoId]/[orcId]/versoes/[versaoId]/enviar-job-modal.tsx) · [`abertura-actions.ts`](app/(app)/orcamentos/[projetoId]/[orcId]/versoes/[versaoId]/abertura-actions.ts) · [`fluxo-abertura.tsx`](app/(app)/orcamentos/[projetoId]/[orcId]/versoes/[versaoId]/fluxo-abertura.tsx)

Produto, Cidade, Regional, GP e Produtor **deixaram de ser campos do modal**
e viraram `<Travado>`. Restam editáveis: nome, as três datas e observações.

⚠️ **O servidor relê esses cinco valores do projeto e do orçamento — não
os aceita do formulário.** Eles saíram do `aberturaJobSchema` e do
`FormData`. Campo travado no HTML não é garantia; a fonte é o banco.

- `jobs.responsavel_id` passou a vir do **GP do orçamento**. Antes vinha de `projetos.responsavel_id`, que agora é só compatibilidade.
- `jobs.produtor_id` nasceu nesta entrega.
- Se algum dos cinco estiver faltando (orçamento anterior a esta entrega), o modal mostra aviso âmbar listando o que falta e trava o botão; a action devolve a mesma lista. **Não inventamos valor padrão** — abrir job com dado faltando é o tipo de furo que aparece meses depois no financeiro.
- `dados.cidade`/`produtoId`/`regionalId` saíram de `DadosJob` e viraram `HerdadosJob`, que o modal só exibe. Com job já aberto valem os valores congelados nele; antes disso, o que está cadastrado hoje.
- Efeito colateral: `cidade-combobox.tsx` e a action `buscarCidades` ficaram sem uso. **Não foram apagados** — quando a carga do IBGE entrar (próximos passos, item 1), o `Select` simples de Cidade do formulário de orçamento precisa virar esse combobox com busca no servidor.

⚠️ **12/08/2026 — desta lista de cinco, dois voltaram a ser editáveis.**
Cidade e Regional saíram de `HerdadosJob` e viraram campos do formulário
de novo; `cidade-combobox.tsx` e `buscarCidades` deixaram de ser órfãos.
Herdados travados hoje são **três**: produto, GP e produtor. Ver a
Entrega 17 (seção 18) e
[`docs/decisions/005-cidade-e-regional-na-abertura.md`](docs/decisions/005-cidade-e-regional-na-abertura.md).

### 12.7 Produto padrão — a marca do cliente

**Arquivos:** [`clientes/actions.ts`](app/(app)/clientes/actions.ts) · [`cliente-form.tsx`](app/(app)/clientes/cliente-form.tsx)

⚠️ **09/09/2026 — o `ProdutosCard` saiu da tela e as marcas subiram para o
formulário.** As marcas extras passaram a ser cadastradas **no mesmo envio
que cria o cliente** — antes só depois de ele existir, o que obrigava a
salvar, entrar no cliente e voltar. A regra desta seção **não mudou**: o
produto padrão continua nascendo junto com o cliente, continua acompanhando
o nome fantasia e continua protegido pelo trigger
`trg_cliente_produtos_padrao` — no formulário ele aparece como linha
travada, só de leitura. `produtos-card.tsx`, `produto-drawer.tsx` e
`produtos-actions.ts` ficaram sem uso e **foram apagados em 09/09/2026**.
Ver
[`docs/decisions/066-o-cliente-nasce-com-marcas-e-portais.md`](docs/decisions/066-o-cliente-nasce-com-marcas-e-portais.md).

Com Produto obrigatório no projeto, cliente sem produto virou beco sem
saída — e só 1 dos 4 clientes tinha produto. A saída foi transformar isso
em regra de negócio: **todo cliente tem um produto que representa a sua
marca** — a matriz, quando não há outras marcas no guarda-chuva.

- `cliente_produtos.padrao` (boolean) + índice parcial único por cliente. **A identificação é a coluna, não a convenção "nome igual ao do cliente"** — convenção não é garantia.
- `criarCliente` grava o padrão junto, com código `PRD-01`. Se esse insert falhar, a action **avisa em vez de redirecionar em silêncio**: o cliente já está gravado e PostgREST não dá transação para desfazer. Mesmo padrão da mensagem "Job criado, mas a planilha interna não foi montada".

⚠️ **17/09/2026 — quem cria a marca padrão agora é o BANCO.** O "avisa em
vez de redirecionar" acima era o remendo de um buraco real: eram dois
INSERTs sem transação, e **150 dos 157 clientes ativos estavam sem marca
nenhuma** (os cadastrados antes de 09/09/2026, quando a action passou a
criá-la). O campo Marca do projeto é obrigatório e só lista marcas do
cliente, então escolher quase qualquer cliente travava ali.

- `20260917160001_marca_padrao_para_clientes_antigos.sql` — backfill:
  PRD-01 com o nome fantasia para quem não tinha nenhuma. Depois dela,
  157 de 157.
- `20260917160002_marca_padrao_nasce_com_o_cliente.sql` — o trigger
  `trg_clientes_marca_padrao`, que cria a PRD-01 na MESMA transação do
  INSERT do cliente, venha ele de onde vier.
- A action passou a **encontrar** a padrão em vez de criá-la, com um
  insert de reserva para a janela entre deploy e migration. Os índices
  únicos que já existiam impedem a duplicata.

⚠️ **17/09/2026 — o cliente se cadastra sem sair do formulário de
projeto** (decisão 089). O campo Cliente virou `CampoCliente`, gêmeo do
`CampoFornecedor` da PP: busca por nome ou código, "+" cadastra, lápis
edita, e o "+" ao lado de Marca abre o mesmo dialog na seção Marcas. O
dialog usa o MESMO `ClienteForm` da página, em `modo="dialog"` — inclusive
a regra de **inativar em vez de apagar** marca e portal já gravados. A
tela `/clientes` não mudou.
- O backfill cobre **todos os clientes, inclusive os que já tinham outros produtos** — promove o homônimo quando existe, senão cria com o próximo `PRD-NN` livre.
- **Imutável:** não pode ser apagado, inativado, despromovido, trocar de cliente nem mudar de código. A única alteração de nome permitida é a que acompanha o nome fantasia.

⚠️ **A proteção mora num trigger (`trg_cliente_produtos_padrao`), não só
na server action.** `CLAUDE.md` pede que regra crítica não dependa do
frontend; aqui não depende nem da API. A action tem um gate próprio só
para devolver a mensagem certa antes do round-trip e registrar a
tentativa como `acao_negada` na auditoria.

- A função é `SECURITY DEFINER` de propósito (lê `clientes` para comparar o nome fantasia; com `INVOKER`, uma RLS restritiva devolveria `NULL` e barraria um rename legítimo). Por isso o **`revoke execute`**: sem ele a função de trigger fica chamável em `/rest/v1/rpc/protege_produto_padrao` — o advisor de segurança do Supabase apontou exatamente isso na conferência desta sessão. O trigger continua disparando; quem o executa é o dono da tabela.
- `atualizarCliente` renomeia o padrão **depois** de gravar o cliente. A ordem é o que faz o trigger aceitar: nesse momento os dois nomes batem.
- **Isto reverteu uma decisão da mesma sessão.** Antes, o rename usava `.eq("nome", nome_antigo)` para não sobrescrever produto ajustado à mão. Com o padrão imutável, "ajustado à mão" deixou de existir: o filtro virou `.eq("padrao", true)` e o padrão espelha o cliente sempre. Produtos comuns seguem intactos.
- Na tela do cliente o padrão encabeça a lista, ganha tarja **MARCA** com cadeado, não abre o editor e não tem botão de inativar.

### 12.8 Verificação (2026-08-06)

`tsc --noEmit`, `next lint` (só o warning pré-existente de `combobox.tsx`,
que o `multi-select.tsx` novo herda por usar o mesmo `role="combobox"`) e
`npm run build` limpos. No navegador, contra o banco real:

- **Projeto criado de ponta a ponta** com 2 regionais (NE, SP) e 5 responsáveis: gravou nas duas tabelas de vínculo, com produto e serviço. Resolve o item 6 dos próximos passos anteriores.
- **Orçamento criado nesse projeto:** Regional ofereceu **só NE e SP**, GP ofereceu **só os 5 responsáveis do projeto**. Gravou regional, cidade, GP e produtor.
- **Serviço do projeto** ofereceu exatamente Ativação, Always On, Fee, Interno; **categoria do orçamento**, exatamente Ativação, Conteúdo, Extra, Influencer.
- **Trigger do produto padrão:** rename, inativação, despromoção e delete testados em SQL direto — os quatro barrados, e ainda barrados **depois** do `revoke execute`.
- **Rename do cliente** com dois produtos: o padrão acompanhou, o comum ficou intacto. Produto comum segue clicável e com botão de inativar; o padrão, não.
- Console do navegador e log do servidor sem erros. Advisor de performance só acusa `unused_index` (INFO) nos índices novos — esperado num banco sem tráfego.
- Todos os registros de teste foram apagados ao final: os 4 clientes reais estão com o produto padrão e nada mais.

⚠️ Como toda sessão deste projeto, o `next dev` escreveu **direto em
produção** (próximos passos, item 5).

### 12.9 O que ficou aberto

1. **`cliente_produtos` tem 1 produto real** (Pevetech). Os outros 3 vieram do backfill com o nome do cliente. Se o time quiser marcas de verdade no guarda-chuva, é cadastro manual na tela do cliente.
2. **Quatro projetos anteriores a esta entrega continuam sem regional** — PEVETE-0001/26 a 0004/26. Criar orçamento neles esbarra no Regional desabilitado até alguém editar o projeto.

   O produto **foi** preenchido (migration `...000006`) porque é determinístico: cada cliente tem exatamente um produto padrão, então para um projeto sem produto informado só existe uma escolha possível.

   ⚠️ **Regional foi deixada em branco de propósito, não por esquecimento.** Escolher "uma qualquer" seria inventar dado de negócio, e o valor errado não se denuncia depois: desce para o orçamento, o job e o financeiro sem sinal nenhum. O campo vazio bloqueia a criação de orçamento e obriga alguém a decidir — que aqui é o comportamento correto. Se um dia o volume tornar a edição manual inviável, o caminho é pedir o de-para ao time, não sortear.
3. ~~**Cidade do orçamento usa `Select` simples** com a lista toda. Correto para as 2 cidades de hoje; troque pelo `CidadeCombobox` quando a carga do IBGE entrar.~~ ✅ **Fechado em 21/08/2026** — ver a nota do fim deste documento.

---

## 13. Entrega 12 — BV por item na tela de Orçamentos

Origem: design `Orcamento - BV - Opcoes.dc.html` (projeto Claude Design
`69342d83`). O design cobre **três** telas; esta entrega é a **parte 1**,
só a de Orçamentos. A parte 2 (acompanhamento do job) é a próxima.

### 13.1 O que é o BV

Valor negociado com o **fornecedor** para que ele devolva parte do custo
à California, como comissão. Só existe em item de **custo tipo A** — o
tipo em que o cliente paga o fornecedor diretamente, e por isso sobra
comissão a negociar. Em B, C e D o botão não aparece.

⚠️ **Hoje o BV não abate custo e não entra em rentabilidade.** O
abatimento só passa a valer quando o valor tiver sido faturado no módulo
de faturamento e estiver no contas a receber aguardando recebimento —
nenhum dos dois existe. Nada em `lib/calculos/versao-totais.ts` foi
tocado nesta entrega, de propósito.

O design trazia um agregado "BV lançado R$ 3.000,00" na barra de resumo
da versão. **Foi removido a pedido do time:** por ora não há visão
agregada, o BV é lido item a item.

### 13.2 Por que tabela própria e não colunas no item

`jobs_itens_orcado` é **cópia** do item da versão, criada na abertura do
job e alterável por errata. Com `bv_valor`/`bv_situacao` como colunas, o
BV do orçamento e o do job seriam registros distintos e divergiriam a
cada errata — o oposto do que o design pede ("o mesmo formulário nas duas
telas, já no item certo").

`itens_bv` tem FK única para `versoes_orcamento_itens`. Como
`jobs_itens_orcado.item_versao_id` aponta para a mesma linha, a parte 2
vai ler e gravar **o mesmo registro**, sem sincronização. O BV também tem
ciclo de vida próprio e vai receber vínculo de faturamento depois, o que
não caberia numa coluna solta.

### 13.3 Migration `20260807000001_itens_bv.sql`

- Enum `bv_situacao`: `a_negociar` · `confirmado` · `recebido` · `cancelado`.
- Tabela `itens_bv`: `item_versao_id` (FK, **unique** — um BV por item),
  `fornecedor_id` (nullable), `valor`, `prazo_repasse`, `situacao`,
  `created_by`, timestamps.
- Trigger `bv_exige_item_tipo_a` (SECURITY DEFINER, `revoke execute`):
  barra BV em item não-A e BV apontando para item de outro tenant. A
  regra é financeira — não podia viver só na Server Action.
- RLS nas 4 operações via `is_tenant_member`, GRANT para `authenticated`,
  índices em tenant/fornecedor/situação, trigger de `updated_at`.

### 13.4 A situação é derivada, nunca escolhida

Decisão do time, e é o ponto mais importante desta entrega. O campo
existe no formulário mas **não é editável por ninguém**:

| Situação | Quem escreve |
| --- | --- |
| `a_negociar` | nasce assim, na tela de Orçamentos |
| `confirmado` | envio ao financeiro, no acompanhamento do job (parte 2) |
| `recebido` | baixa no contas a receber (módulo futuro) |
| `cancelado` | remoção do BV, ou troca do tipo de custo para fora de A |

`situacao` **não entra** em `lib/validations/bv.ts`: o formulário não
manda o campo e a Server Action é quem decide. Ela só escreve
`a_negociar`, e apenas em dois momentos — BV novo, ou BV voltando de
`cancelado`.

### 13.5 "Remover BV" é cancelamento, não exclusão

`cancelarBv` faz `update situacao = 'cancelado'`; a linha permanece. A
página carrega só os BVs ativos (`.neq("situacao", "cancelado")`), então
o cancelado **some da planilha** e o quadrado volta a `+BV`.

Lançar de novo no mesmo item **reaproveita a linha** (decisão do time) e
devolve a situação para `a_negociar`. Os valores antigos são
sobrescritos; quem guarda o que havia antes é a auditoria —
`item_bv.cancelado` grava o valor, e o relançamento marca
`substituiu_cancelado: true`.

> Para a parte 2 o time sinalizou que BVs confirmados provavelmente
> **precisarão ser registrados** em vez de sobrescritos. Se isso se
> confirmar, o caminho é trocar `uniq_bv_item` por um índice parcial
> ("um BV ativo por item", ignorando cancelados) — a modelagem atual não
> impede essa evolução.

### 13.6 Confirmado e recebido travam o BV

A partir de `confirmado` o BV saiu das mãos do orçamento. **Nem editar
nem cancelar**, mesmo em versão aberta: o formulário abre em consulta
(campos desabilitados, sem Salvar e sem Remover, botão vira "Fechar") e
tanto `salvarBv` quanto `cancelarBv` rejeitam no servidor.

### 13.7 Troca de tipo de custo resolve o BV

Sair de A deixaria o BV órfão — invisível na tela, vivo no banco. Por
isso `atualizarCampoItem` passou a tratar o caso:

- BV em `a_negociar` → **cancela junto**, com auditoria
  (`motivo: "tipo_custo_deixou_de_ser_a"`).
- BV `confirmado`/`recebido` → **bloqueia a troca de tipo**, com mensagem
  explícita. Cancelar dinheiro que já foi ao financeiro como efeito
  colateral de outra célula seria perda silenciosa.

A consulta extra só roda quando `campo === "tipo_custo"` e o valor novo
não é `A`. O caminho quente da edição inline (cada Enter numa célula
numérica) continua com um round-trip só — ver `docs/PERFORMANCE.md`.

### 13.8 Interface

**Calha da linha** (`itens-table.tsx`): o quadrado de 26px fica à
**esquerda** da lixeira, na mesma posição que ocupará na planilha do job.
Vazado com `+BV` quando não há BV; preenchido com `BV` (sem o `+`) quando
há. Nenhuma coluna nova entrou na grade.

A trilha passou a existir **também em versão congelada**, coisa que antes
não acontecia: aprovada ou cancelada, ela aparece só se houver BV a
consultar, e só com o quadrado (sem lixeira). A calha reservada na página
foi de `pr-12` para `pr-16` (quadrado + lixeira); em versão congelada com
BV, `pr-10`. O alinhamento entre os cards de grupo e o card de Totais
continua batendo porque os dois compartilham o mesmo `pr`.

**Formulário** (`bv-dialog.tsx`): dialog de duas colunas. À esquerda,
Orçado, Planejado e a rentabilidade do item, em leitura — editar número
de planilha continua sendo na planilha. À direita, **Fornecedor** (acima
do valor, opcional aqui), **Valor do BV** com o percentual sobre o total
orçado calculado ao vivo, **Prazo de repasse** e a situação em leitura.

### 13.9 Verificação (2026-08-07)

`tsc --noEmit`, `next lint` (só os warnings pré-existentes de
`combobox.tsx` e `multi-select.tsx`) e `npm run build` limpos. No
navegador, contra o banco real:

- **Tipo B** mostra só a lixeira; **tipo A sem BV**, o `+BV` vazado.
- **Salvar sem fornecedor** grava — e revelou um bug real: o `.uuid()` do
  Zod roda **antes** do `.transform()`, então a string vazia era
  reprovada com "Fornecedor inválido". Corrigido com `preprocess`.
- **Percentual ao vivo:** 750,50 sobre 5.000 → 15,0%.
- **Ciclo completo:** lançar → quadrado preenchido → reabrir com valores
  → editar (UPDATE, sem duplicar) → remover → linha vira `cancelado` →
  quadrado volta a `+BV` → formulário reabre em branco → lançar de novo
  reaproveita a mesma linha e volta a `a_negociar`.
- **Auditoria:** `lancado 500` → `cancelado 500` → `lancado 900` com
  `substituiu_cancelado: true`.
- **Versão aprovada:** sem BV, nenhuma trilha; com BV, só o quadrado
  preenchido, "Ver BV", campos travados, sem Salvar/Remover.
- **BV confirmado em versão rascunho:** abre travado, com o aviso "Já foi
  enviado ao financeiro".
- **Troca de tipo:** A → B com BV `a_negociar` cancelou o BV e registrou
  o motivo na auditoria. A → C com BV `confirmado` foi **bloqueada**, com
  mensagem, e o tipo reverteu para A na tela.
- **Banco:** trigger rejeita insert em item não-A; `uniq_bv_item` rejeita
  o segundo BV. Advisors de segurança não acusam nada em `itens_bv` nem
  na função nova; performance só acusa `unused_index` (INFO), esperado em
  tabela sem tráfego.
- Console sem erros. Registros de teste apagados ao final.

⚠️ Como toda sessão deste projeto, o `next dev` escreveu **direto em
produção** (próximos passos, item 5).

### 13.10 O que ficou aberto

1. **A parte 2 (acompanhamento do job) não existe ainda.** Enquanto ela
   não entra, nenhum BV chega a `confirmado` pelo caminho normal — os
   testes desse estado foram feitos com `update` em SQL.
2. **`recebido` não tem produtor.** Depende do contas a receber. Até lá o
   estado só é alcançável por SQL.
3. **Permissão por papel não foi implementada** — decisão do time: "por
   enquanto todos". Orçamento e Jobs são preenchidos pelo produto e pelo
   GP, que precisam ver. Quando entrarem papéis sem acesso, o filtro vale
   para o botão da calha **e** para as duas Server Actions.
4. **`BV_SITUACOES` em `lib/types.ts` está sem uso** desde que o select
   saiu do formulário. Foi mantido porque a parte 2 deve precisar dele
   para exibir os quatro estados.

---

## 14. Entrega 13 — BV na planilha do job (parte 2) + BV↔PP por tipo

Fecha o design `Orcamento - BV - Opcoes.dc.html`, com quatro mudanças
pedidas pelo time em cima dele.

### 14.1 Tipo A **ou D**, nas duas telas

Migration `20260807000002_bv_tipo_a_ou_d.sql`. O critério do BV nunca foi
a letra, é *"o cliente paga o fornecedor diretamente"* — verdade em A e em
D. B (bi-tributação) e C passam pela California e seguem sem BV.

Vale nas duas telas porque **o BV é um registro só**: um BV criado num
item D pelo job seria rejeitado pelo trigger antigo. A função trocou de
nome junto com a regra (`bv_exige_item_tipo_a` → `bv_exige_item_com_bv`),
porque o nome passaria a mentir.

### 14.2 BV e PP não coexistem na calha

Mudança de design pedida pelo time: a coluna **Tipo** decide qual botão a
linha mostra.

| Tipo | Calha |
| --- | --- |
| A, D | quadrado de BV |
| B, C | Ver PP / Gerar PP |

Levantamento antes de mudar: as 6 PPs existentes estão **todas em itens
tipo B**. Nenhuma PP ficou inacessível.

### 14.3 Módulo compartilhado `app/(app)/_bv/`

O formulário e as actions passaram a ser usados por duas rotas, então
saíram de dentro de `orcamentos/` para uma pasta privada (`_` = fora do
roteamento do App Router):

- `_bv/actions.ts` — `salvarBv`, `confirmarBv`, `cancelarBv`.
- `_bv/bv-dialog.tsx` — o formulário, com variante por `origem`.

Toda escrita revalida **as duas rotas** (versão e job): é o mesmo BV nas
duas telas, e trocar de tela não pode mostrar valor velho de cache.

**A guarda de "versão congelada" virou dependente da origem.** Era um
`if` simples e não podia continuar sendo: a planilha do job trabalha
sobre a versão **aprovada**, que é justamente o estado que o orçamento
bloqueia.

| Origem | Regra |
| --- | --- |
| `orcamento` | versão não pode estar aprovada nem cancelada |
| `job` | versão aprovada é o caso normal; só `cancelada` barra |

### 14.4 Salvar e Confirmar

Na planilha do job o rodapé tem **dois** botões, não um:

- **Salvar** — grava mantendo `a_negociar`. Sem popup, sem exigir
  fornecedor. É o que permite ajustar o BV depois da aprovação sem bater
  o martelo (decisão do time; o pedido original era só "Confirmar").
- **Confirmar** — exige fornecedor, abre o popup de "tem certeza" e
  enviaria ao financeiro.

Confirmar grava antes de confirmar: sem isso, o financeiro receberia um
valor diferente do que está na tela.

⚠️ **O botão do popup nasce desabilitado**, a pedido do time: não existe
módulo de faturamento para onde enviar. O popup explica o motivo — botão
morto sem explicação lê como defeito. `confirmarBv` está implementado e
foi testado (ver 14.7); é só liberar o `confirmDisabled` quando o módulo
existir.

`ConfirmDialog` ganhou `confirmDisabled` + `confirmDisabledReason` para
isso — desabilita só o confirmar, mantendo o cancelar vivo.

### 14.5 Fornecedor obrigatório e o destaque de quem não tem

No orçamento o fornecedor segue opcional; **no job é obrigatório para
confirmar** — quem vai devolver a comissão precisa ter nome antes de
virar cobrança. A trava vale na tela e em `confirmarBv`.

O BV lançado sem fornecedor ganha **destaque âmbar** na calha do job
(quadrado âmbar + pontinho), com tooltip dizendo o que falta. É o
"destaque quando chegar na tela de acompanhamento" combinado na Entrega
12.

### 14.6 Realizado no lugar da rentabilidade

Na variante job o terceiro bloco do formulário é o **Realizado**, não a
caixa de rentabilidade do item — é o número que importa em execução, e a
rentabilidade continua no rodapé do grupo. No orçamento nada muda: lá não
existe realizado.

### 14.7 Verificação (2026-08-07)

`tsc --noEmit`, `next lint` (só os warnings pré-existentes) e
`npm run build` limpos. No navegador, contra o banco real, no JOB-0002:

- **Troca BV↔PP:** "Gerador" e "Luz" (A) mostram BV; os itens B mostram
  PP. Nenhuma linha com os dois.
- **Formulário no job:** bloco Realizado presente, caixa de rentabilidade
  ausente, rodapé com Cancelar / Salvar / Confirmar, fornecedor marcado
  com `*`.
- **Confirmar sem fornecedor:** bloqueado com mensagem, popup não abre.
- **Confirmar com fornecedor:** popup abre com valor e nome do fornecedor
  no texto, e o botão "Confirmar envio" vem **desabilitado**, com o
  motivo escrito.
- **Salvar pelo job:** gravou `a_negociar`, auditoria com `origem: "job"`.
- **Destaque âmbar:** BV salvo sem fornecedor ficou âmbar, com o tooltip
  "sem fornecedor — defina antes de confirmar".
- **Tipo D:** item marcado como D (versão + cópia do job) mostrou BV, e o
  trigger aceitou o UPDATE. Restaurado para A depois.
- **`confirmarBv`:** verificado habilitando o botão do popup
  temporariamente — gravou `confirmado`, registrou `item_bv.confirmado` e
  travou o BV (campos desabilitados, só "Fechar"). O botão foi devolvido
  ao estado desabilitado em seguida.
- Console sem erros em aba limpa. Registros de teste apagados ao final.

⚠️ Como toda sessão deste projeto, o `next dev` escreveu **direto em
produção** (próximos passos, item 5).

### 14.8 Divergência de tipo entre a versão e a cópia do job

Achado durante esta entrega e **resolvido nela** (as regras vieram do
time depois de reproduzido o problema).

**O problema.** A planilha do job lê `jobs_itens_orcado.tipo_custo` (a
cópia), mas o trigger validava `versoes_orcamento_itens.tipo_custo` (a
versão). A errata altera **só a cópia** — de propósito, para a versão
seguir sendo o que o cliente aprovou ([actions-errata.ts:288](app/(app)/jobs/[jobId]/realizado/actions-errata.ts:288)).
Reproduzido no JOB-0002: item levado de B para A passou a mostrar `+BV`
e o banco recusou com *"BV só pode ser lançado em item de custo tipo A ou
D"* — mensagem que contradizia a tela.

⚠️ Vale registrar porque a intuição engana: **a versão estar travada é o
que garante a divergência, não o que a impede.** A cópia anda com a
errata; a versão fica parada.

**As três regras que resolveram** (decisão do time):

1. **Depois da errata, quem manda é a cópia** — migration
   `20260807000003`. O trigger aceita quando a versão **ou** a cópia
   forem A/D; `carregarContexto` aplica a mesma regra. Se a planilha do
   job diz A, o BV grava.
2. **Errata não troca tipo de item com PP ativa ou BV confirmado/recebido**
   — bloqueio **por item** (os outros da errata seguem) e **só na troca
   de tipo** (corrigir valor unitário com PP ativa continua permitido,
   como sempre foi). A mensagem nomeia o item e o que cancelar.
3. **Errata que tira o item de A/D cancela o BV `a_negociar`** junto,
   com auditoria (`motivo: "errata_mudou_tipo_de_custo"`). **A→D não
   cancela**: em D o cliente também paga o fornecedor direto e o BV
   segue válido.

Verificado com erratas reais no JOB-0002: o cancelamento automático
(A→B), a gravação do BV com versão B + cópia A, e o bloqueio por BV
confirmado — que recusou **antes** de gravar qualquer coisa (nenhuma
errata criada, tipo intacto). Dados de teste revertidos ao final,
inclusive `jobs.valor_total`.

### 14.9 O que ficou aberto

1. **`recebido` continua sem produtor** — depende do contas a receber.
2. **Permissão por papel** segue não implementada (decisão do time: "por
   enquanto todos").
3. **A trava por PP ativa vale só na troca de tipo.** Um item com PP
   emitida ainda aceita correção de valor unitário por errata — é o
   comportamento que já existia, e o time optou por não mexer nele
   agora.

---

## 15. Entrega 14 — orçamento do projeto e visão agregada editável

Fecha o design `Orcamento do Projeto - Multi Jobs.dc.html` e o estende com
a visão agregada, pedida em cima dele. São duas telas novas que dividem o
mesmo motor: montar vários orçamentos de job num lugar só e gravar todos
de uma vez.

### 15.1 O seletor de "+ Novo orçamento"

⚠️ **Revisto em 2026-09-08 (decisão 060).** O seletor acabou: "+ Novo
orçamento" é um `<Link>` direto para `/orcamentos/[projetoId]/novo`, e a
porta "Criar orçamento do projeto" saiu junto com o editor multi-jobs
(`/multi`). O que segue nesta seção e na 15.2 descreve como a entrega
nasceu; o que dela continua vivo é a visão agregada (`/agregado`), que
ainda cria orçamento novo pelo mesmo motor. Ver a nota do dia, no fim
deste arquivo.

Na lista de orçamentos do projeto o botão virou menu com duas portas:

- **Criar orçamento de um job** — o fluxo de sempre, intacto.
- **Criar orçamento do projeto** — abre `/orcamentos/[projetoId]/multi`.

O menu é feito à mão em `novo-orcamento-menu.tsx`, sem Radix: o botão
precisa continuar sendo a âncora vermelha do cabeçalho, e um
`DropdownMenu` traria trigger próprio para desfazer peça por peça.

⚠️ **Enxugado para o design (2026-08-13).** O pop-up usava `shadow-brand`, e o
halo vermelho do token (`rgba(231,75,86,0.35)`) aparecia atrás do card. Passou
para `shadow-elevated`, a sombra neutra — **o token não mudou**, e segue valendo
para os botões e drawers que o usam. Junto: cada opção virou uma linha só
(rótulo + `ChevronRight`), as duas descrições saíram, e entrou uma divisória
entre elas, recuada até o texto para não cortar a coluna dos ícones. O que cada
porta faz continua registrado aqui e no comentário do componente — a tela deixou
de explicar.

### 15.2 Rascunho no cliente, gravação em lote

**Decisão central da entrega.** No editor do orçamento do projeto nada
toca o banco enquanto o usuário não clicar em "Salvar orçamentos": criar
o orçamento, importar a planilha, digitar item, lançar BV — tudo vive no
estado do React.

A consequência que justifica o desenho: **abandonar a tela não deixa
meio-orçamento gravado no projeto**. O preço é uma action de parse que só
lê o XLSX sem persistir (`_rascunho/actions.ts`), e o arquivo original
fica com o cliente até o salvamento, quando sobe para o bucket junto com
o registro em `orcamento_importacoes`.

### 15.3 A planilha é a mesma, muda só o destino da escrita

`ItensTable` e `BvDialog` ganharam um **adaptador de persistência
opcional**. Sem ele, gravam nas Server Actions de sempre; com ele, mexem
no rascunho em memória.

```ts
export interface AdaptadorItens {
  atualizarCampo: (itemId, campo, valor) => Promise<ActionResult>;
  adicionar: (grupoId, formData) => Promise<ActionResult>;
  remover: (itemId) => Promise<ActionResult>;
  aposEscrita: () => void; // router.refresh() no servidor, no-op no rascunho
}
```

Por que isso e não uma grade nova: são ~1400 linhas de planilha com
edição inline, trilha de ações, BV e regra de tipo de custo. Duplicar
significaria duas grades divergindo a cada ajuste. A validação continua
sendo a mesma porque os schemas Zod (`itens.ts`, `bv.ts`, `grupos.ts`)
são importáveis dos dois lados.

`OrcamentoForm` ganhou o mesmo tratamento: `onRascunho` valida com o
`orcamentoSchema` de sempre e devolve os campos em vez de gravar.

### 15.4 Parâmetros: um conjunto no editor, um por orçamento na agregada

No editor do orçamento do projeto moeda, honorários e imposto são um
conjunto só, no cabeçalho, aplicado a todas as v1 criadas. **Exceção:**
planilha importada traz o % de honorários negociado nela, e ele vence o
do cabeçalho *naquele* orçamento.

Na visão agregada cada orçamento tem os seus, editáveis pelo botão de
porcentagem do card — ali cada versão já nasceu com as suas.

### 15.5 Card de Totais consolidado

`_totais/totais-projeto-card.tsx`, no mesmo molde da visão agregada do
módulo de Jobs: uma linha por orçamento, fechamento por tipo de custo e
painel de resultado. Sem o bloco REALIZADO — na fase de orçamento ele não
existe.

Por isso `PainelResultado` ganhou `somentePlanejada`, que esconde o
seletor Planejada/Realizada e tira o sufixo dos rótulos ("Resultado
geral", não "Resultado geral planejado"). Sem essa flag o painel abriria
em "Realizada" e mostraria uma coluna de travessões como se fosse
resultado.

**Taxas divergentes:** os valores em R$ são a soma orçamento a orçamento;
o percentual exibido é a média das taxas em uso, com nota explicando
quando elas divergem. Mesma convenção do card de Jobs.

### 15.6 Visão agregada: qual versão vale

`/orcamentos/[projetoId]/agregado`, alcançável pelo botão "Visão
agregada" no cabeçalho da lista.

Para cada orçamento vale a **versão aprovada**; sem ela, a mais recente
não cancelada. A regra evita o caso de aprovar a v2, abrir uma v3 de
rascunho e o total do projeto mudar sem ninguém ter decidido isso.

Entram todos os orçamentos do projeto, inclusive os sem nenhuma versão
(aparecem zerados, com o motivo). Cancelados e recusados ficam de fora.

### 15.7 O que pode ser editado — e o que o domínio proíbe

A visão agregada é **editável**, e é a continuação natural do orçamento do
projeto: os orçamentos podem ter nascido ali ou um a um, e todos são
ajustados no mesmo lugar, com o impacto visível no consolidado.

Duas travas não são negociáveis na tela:

| Situação | Comportamento |
|---|---|
| Versão aprovada | Somente leitura, com o motivo à vista |
| Orçamento `job_criado` (job aberto pelo financeiro) | Somente leitura |
| Demais (`rascunho`, `em_revisao`, `enviado_cliente`) | Editável |

**Esta tela nunca cria versão nova de um orçamento existente.** As edições
caem na versão aberta. Versão nova continua sendo ato da tela do
orçamento — decisão do time, para a agregada não virar uma fábrica de
versões a cada ajuste de digitação.

Criar orçamento *novo* é permitido: entra como rascunho e vira registro no
mesmo "Salvar alterações".

O servidor reconfere as duas travas. Esconder botão não é trava.

### 15.8 "Salvar alterações" reconcilia por id

O cliente manda o **estado desejado inteiro**, não um diff. O servidor
carrega o que está gravado e resolve:

- grupo/item **com id** → UPDATE, e só quando algum campo mudou;
- **sem id** → INSERT;
- presente no banco e **ausente do payload** → DELETE.

Itens são apagados **antes** dos grupos: a FK entre os dois é
`on delete restrict`. O BV entra no mesmo diff — cria, atualiza ou
cancela (nunca apaga: cancelar é o mesmo caminho do botão "Remover BV").

Deixar a conta no servidor evita que o cliente rastreie remoções, e é lá
que tenant e travas são conferidos de qualquer forma.

Os orçamentos novos reaproveitam `salvarOrcamentosDoProjeto`, uma chamada
por orçamento — cada um tem parâmetros próprios, e a action já cuida de
código sequencial, importação e rollback.

### 15.9 O mapa de ids que evita linha duplicada

Achado no teste. Depois de um salvamento bem-sucedido as linhas criadas
continuavam com id local no estado do cliente; um segundo "Salvar
alterações" antes de a página recarregar as inseriria de novo — e
recarregar pode falhar (o `router.refresh()` de dev chegou a devolver
503 durante a verificação).

A action passou a devolver `ids: Record<localId, idReal>` e o editor
troca os ids na hora, sem depender do recarregamento.

Junto veio outro ajuste: o retrato usado para responder "houve mudança?"
saiu de uma `ref` (que não redesenha) para estado, e o campo `aberto` foi
excluído da comparação — expandir um card não é alteração de conteúdo.

### 15.10 Organização

| Pasta | Papel |
|---|---|
| `orcamentos/_rascunho/` | tipos, helpers, card de orçamento, card de grupo, modais de importação e parâmetros, action de parse |
| `orcamentos/_totais/` | card de Totais consolidado, usado pelas duas telas |
| ~~`[projetoId]/multi/`~~ | apagado em 2026-09-08 (decisão 060); a action de gravação em lote foi para `_rascunho/salvar-em-lote.ts` |
| `[projetoId]/agregado/` | visão agregada editável + action de "Salvar alterações" |

Mesma convenção do `_bv/`: pasta com prefixo `_` não vira rota.

**Nenhuma migration.** Toda a entrega roda sobre o schema existente.

### 15.11 Verificação (2026-08-10)

Exercitado no projeto TESTE-0001/26, contra a base real:

1. **Editor do orçamento do projeto** — job montado à mão, item digitado
   inline, BV de R$ 1.500 lançado, salvo como `TESTE-0001/26-03`.
   Conferido no banco: orçamento + v1 + grupo + item + `itens_bv` em
   `a_negociar`.
2. **Importação** — planilha gerada no formato oficial (2 grupos, 4
   itens) importada num segundo job, salva como `TESTE-0001/26-04`.
   Versão nomeada "Importada de…", **honorários 12% lidos da planilha
   sobrescrevendo os 0% do cabeçalho só nesse orçamento**, arquivo no
   bucket e registro em `orcamento_importacoes` com as contagens do
   reparse no servidor.
3. **Visão agregada** — edição de valor, inserção e remoção de item, cada
   uma confirmada no banco. Em todas, o orçamento permaneceu em **v1**:
   nenhuma versão nova criada.
4. **Duplo salvamento sem recarregar** — segunda gravação atualizou a
   linha criada na primeira em vez de inseri-la de novo.
5. **Travas** — no projeto PEVETE-0001/26, os três orçamentos com job
   aberto aparecem em consulta, com faixa explicando o motivo e sem
   nenhum controle de edição.
6. **Guardas de saída** — o aviso do navegador bloqueou a navegação com
   rascunho montado; o "Cancelar" pediu confirmação antes de descartar.
7. **Sem regressão** na visão agregada de Jobs: o seletor
   Planejada/Realizada continua lá, abrindo em "Realizada".

Lint, typecheck e build limpos.

### 15.12 O que ficou aberto

1. **Sem transação cobrindo o lote.** Se um orçamento novo falhar no meio
   do "Salvar alterações", as edições que já entraram permanecem — a
   mensagem diz isso explicitamente. Fechar exigiria uma função no
   Postgres, fora do que foi pedido.
2. **Dados de teste na base.** No TESTE-0001/26: o `-01` teve o item
   **GP** alterado de R$ 10.000 para R$ 12.500 e ganhou **Estagiario** a
   R$ 700; os `-03` e `-04` foram criados nos testes. Reverter é decisão
   do time.
3. **Ordem dos itens é global na versão.** A reconciliação renumera
   `ordem` a cada salvamento seguindo a ordem da tela. Não há
   reordenação manual (arrastar) em nenhuma das duas telas.

---

## 16. Entrega 15 — cores dos blocos e faixa do agrupamento

**Data:** 2026-08-11 · **Branch:** `design/bv-botoes-adicionar-abrir`
**Origem do design:** projeto Claude Design `69342d83-28d9-4bea-a8af-c99e233f5f13`,
arquivo `Comparativo Cores - Orcamento e Job.dc.html`, lido via MCP `claude_design`.
O design cobre orçamento e job de uma vez; a parte de Jobs está na Parte IV do
`HANDOFF_JOBS.md`.

⚠️ **A regra em si não mora aqui.** O sistema de cor por bloco, as grades
compartilhadas e a faixa do agrupamento são transversais aos dois módulos —
estão em `docs/09-identidade-visual-ui.md`, seções "Cores das planilhas",
"Grades compartilhadas" e "Faixa do agrupamento". Duplicar a spec nos dois
handoffs faria as cópias divergirem, que é o defeito que esta entrega corrigiu
no código. Aqui fica só o que é do módulo de Orçamentos.

### 16.1 O que mudou nas telas de orçamento

1. **Paleta trocada.** ORÇADO era bege/grafite e virou azul; PLANEJADO era azul
   e virou verde; RENTABILIDADE era verde e virou grafite. Vale na versão
   individual, nos cards de grupo do rascunho/agregada e nos dois cards de
   Totais.
2. **A barra de título do card de grupo saiu.** O nome subiu para a faixa do
   `<thead>`; contador e lixeira foram para a calha. Vale em `GrupoCard`
   (versão) e `GrupoRascunhoCard` (agregada). O input de renomear inline da
   agregada continua funcionando dentro da faixa.
3. **Totais da agregada ganhou o bloco RENTABILIDADE**, que os cards de grupo
   acima já tinham e ele não. Cada linha de orçamento agora mostra a própria
   rentabilidade em R$ e %, e o rodapé fecha a coluna — a linha "Rentabilidade"
   solta que existia embaixo virou redundante e saiu (mesmo número, melhor
   posicionado, via `calcularRentabilidade`).
4. **Alinhamento.** `grade-colunas.tsx` saiu de dentro de `versoes/[versaoId]/`
   e virou `app/(app)/_planilha/grade-orcamento.tsx`, agora compartilhado pelas
   **três** tabelas (itens, Totais da versão, Totais da agregada). Na agregada
   também foi preciso mexer no aninhamento — ver "Grades compartilhadas" no doc.

### 16.2 Decisões do time nesta entrega

Três perguntas feitas antes de codar:

- **Controles do grupo:** vão todos para a faixa + calha, não sobra barra fina.
- **Escopo:** *"Essa modificação é de design, e não deverá afetar as informações
  presentes no modelo atual."* Nenhum bloco novo, nenhuma coluna a mais — a
  exceção é a rentabilidade que faltava no Totais da agregada, pedida
  explicitamente no mesmo enunciado.
- **Cor da rentabilidade:** *"Sempre grafite"* — inclusive negativa.

### 16.3 Verificação

`tsc --noEmit --incremental false` e `next lint` limpos. Alinhamento conferido
medindo `getBoundingClientRect()` no navegador, não a olho:

| Tela | Fronteiras das colunas | Resultado |
|---|---|---|
| Versão individual | idênticas nas 2 tabelas | exato |
| Agregada de orçamento | 111/511/898/1284/1491 vs 112/512/897/1283/1490 | 1px (borda a mais do card do orçamento) |

---

## 17. Entrega 16 — Faturamento previsto × Valor do Job, e as subdivisões de custo

**Data:** 2026-08-11 · **Origem:** planilhas oficiais do time, não um design.
`OrçadoPlanejadoRealizado (1).xlsx` (Corona) e
`[INT] SJ PEPSI CG - NE - 2026.xlsx` (a que valeu como referência final).

⚠️ **A regra em si não mora aqui.** A matriz dos sete tipos de custo e as duas
fórmulas de fechamento estão em `docs/decisions/003-tipos-de-custo.md`, e a
fonte no código é `REGRAS_TIPO_CUSTO` em `lib/calculos/versao-totais.ts`. Aqui
fica só o que é do módulo de Orçamentos. A parte de Jobs está na Parte V do
`HANDOFF_JOBS.md`.

### 17.1 O problema: um número fazia o papel de dois

O card de Totais mostrava só "Faturamento previsto", e ele somava **todo** o
custo. Isso confundia duas coisas que o time trata separado:

- o que a California **emite nota**;
- o que o cliente **se compromete a gastar**, incluindo o que ele paga direto
  ao fornecedor.

Nos tipos de pagamento direto (A · Direto, D, F) o principal nunca passa pela
agência — só o honorário. Somá-lo ao faturamento inflava a receita da
California pelo valor do fornecedor.

### 17.2 As duas linhas

```
faturamento previsto = Σ(AR, B, C)     + honorários + imposto
valor do job         = Σ(tudo menos D) + honorários + imposto
```

Os dois compartilham honorários e imposto; mudam só em quais principais
entram. **O Valor do Job é o número que a planilha oficial chama de
`FATURAMENTO`** — o que o sistema calculava antes.

`Resultado operacional` e `Resultado geral` passaram a usar o **Valor do Job**
como base. O custo descontado é o do job inteiro, então a receita comparada
precisa ser a do job inteiro; com o faturamento previsto ali, o resultado caía
pelo valor dos custos que a agência nem desembolsa.

### 17.3 Sete tipos onde havia quatro

`A` virou A · Direto e ganhou o irmão `AR` (A · Repasse, com o principal
passando pela California). Entraram `F` (F · Externo, hoje espelho do A ·
Direto) e `FI` (F · Interno, sem honorários). As letras "cruas" ficaram com o
comportamento que já era delas — **nenhum backfill foi preciso**.

A regra virou **dado, não `if`**: `REGRAS_TIPO_CUSTO` é uma matriz de quatro
booleanos por tipo (`fatura`, `valorJob`, `honorarios`, `imposto`). Tipo novo é
uma linha a mais. Há guarda de exaustividade: tipo que entre em `TipoCusto` e
não seja listado em `TIPOS_CUSTO` **para de compilar**.

### 17.4 O que mudou nas telas de orçamento

1. **Card de Totais da versão e da agregada** ganharam a linha "Valor do Job"
   logo abaixo de "Faturamento previsto" — vermelho California em cima, preto
   embaixo. O fechamento por tipo de custo passou a listar os sete — **hoje são
   cinco linhas**, ver a nota de 12/08/2026 no fim da seção.
2. **Cabeçalhos** (`ResumoRentabilidade`, no editor da agregada e do multi)
   mostram **só o Valor do Job** — o bloco que dizia "Faturamento previsto"
   passou a dizer "Valor do Job", sem ganhar bloco novo.
3. **Fluxo de abertura**: a barra fixa do rodapé e o pop-up de aprovação
   mostram **só o Valor do Job**. Os dois modais do envio (`EnviarJobModal`,
   `ConfirmarEnvioModal`) mostram **os dois**, no quadro "Fechamento da versão"
   — é a última conferência antes de criar o job, e o time decidiu manter.
   `jobs.valor_total` recebe o **Valor do Job**; `jobs.faturamento_previsto`
   é novo.
4. **A legenda das fórmulas virou componente único**,
   `components/legenda-fechamento.tsx`. Estava copiada em quatro arquivos — o
   mesmo defeito que a Entrega 15 corrigiu nas cores.
5. **`TIPOS_COM_BV` centralizou** em `versao-totais.ts` como o predicado
   `aceitaBV()`. Estava duplicado em nove arquivos. A regra continua `('A','D')`
   e espelha o trigger `bv_exige_item_com_bv` — A · Repasse e os F não têm BV.

⚠️ **Correção de escopo (2026-08-12).** O pedido do time foi a linha "Valor do
Job" **nos Totais**. A primeira versão desta entrega estendeu o par de números
por conta própria para cabeçalhos, barra fixa, KPIs do multi e lista de jobs —
não foi pedido, e na lista o número a mais **empurrou o botão "Visão agregada"
para a linha seguinte**. Revertido nos commits `408444b`, `5654c87` e `5a2e24f`.
A regra que ficou: **fora dos cards de Totais, um número só — o Valor do Job.**

⚠️ **Fechamento em cinco linhas (2026-08-12).** A pedido do time, o painel
"Fechamento do orçado · por tipo de custo" soma as subdivisões: `A` + `AR` e
`F` + `FI` viram uma linha cada. Sete linhas viraram cinco, nas quatro telas de
Totais. Em 13/08/2026 os rótulos viraram **`Sub-total A` … `Sub-total F`**, o
mesmo nome que o XLSX exportado já usava; os descritores ("Bi-trib.", "Sem
honor.", "Interno") saíram do painel e seguem na legenda do rodapé. **Só a
leitura mudou** — a conta continua tipo a tipo em `REGRAS_TIPO_CUSTO`, e nenhum
total se moveu. A fonte das linhas é
`LINHAS_FECHAMENTO_POR_TIPO` (`lib/calculos/versao-totais.ts`), com guarda de
exaustividade. A legenda do rodapé e o XLSX exportado seguem com os tipos
separados. Regra completa em `docs/decisions/003-tipos-de-custo.md`.
As exceções, todas conversadas com o time, estão em 17.4 item 3 (os dois modais
do envio) e no card de Erratas (`HANDOFF_JOBS.md`, seção 28).

### 17.5 O Excel exportado ao cliente não mudou

Continua mostrando **só o Valor do Job**, no rótulo `FATURAMENTO` que sempre
teve. Decisão do time: a quebra entre o que a California fatura e o que o
cliente paga direto é leitura interna.

### 17.6 Decisões do time nesta entrega

Quatro rodadas de pergunta antes de codar — a primeira planilha e o enunciado
inicial se contradiziam:

- **"apenas não podemos faturar o custo A"** foi o enunciado inicial. A
  planilha Corona, porém, somava A e D na mesma célula (`SUB-TOTAL A e D`) e
  os dois davam faturamento **idêntico** — verificado replicando a fórmula e
  batendo com a célula `G64`. A referência não separava o que o enunciado
  separava.
- A segunda planilha separou os subtotais e tirava o **D** do `TOTAL`, não o A.
  Decisão final do time: **A, D e F ficam fora**, e o AR entra.
- **Base do resultado:** Valor do Job, "para o resultado não despencar".
- **Modal e listagens:** mostram os dois.

### 17.7 Verificação

`tsc --noEmit` e `next lint` limpos; `npm run build` compila. O cálculo do
código foi conferido **contra a planilha oficial, não contra uma réplica**:

| Aba de `[INT] SJ PEPSI CG - NE - 2026` | Honorários | Imposto | Valor do Job × célula `FATURAMENTO` |
|---|---|---|---|
| SJ PEPSI 26 | 57.877,20 | 59.749,42 | 599.936,62 ✅ |
| SJ PEPSI 26 (MS) | 57.877,20 | 59.749,42 | 599.936,62 ✅ |
| SJ PEPSI 26 (Tudo custo B) | 57.877,20 | 105.619,56 | 645.806,76 ✅ |
| SJ PEPSI 26 (MS c margem) | 60.064,80 | 64.704,76 | 625.309,56 ✅ |
| PAINEL EXTRA | 8.400,00 | 2.038,67 | 80.438,67 ✅ |

Nas quatro telas, no navegador, com dados reais: versão do orçamento (A=4.000)
deu `14.514,73 / 18.514,73`; agregada de orçamentos, diferença de exatos
R$ 84.000 — o subtotal A.

⚠️ **Armadilha de leitura de Excel:** `getCell` do ExcelJS devolve o valor da
célula mestre para todas as células de uma mesclagem, o que infla somas
recalculadas linha a linha. Duas abas "divergiram" por isso antes de o erro ser
achado. Ao conferir planilha, ler os **subtotais que ela mesma calculou**.

### 17.8 Migrations desta entrega

| Migration | O que faz |
|---|---|
| `20260811000004_tipos_custo_subdivisoes.sql` | `AR`, `F`, `FI` no enum `tipo_custo`. Isolada: valor novo de enum não pode ser usado na mesma transação em que é criado |
| `20260811000005_jobs_faturamento_previsto.sql` | `jobs.faturamento_previsto` + backfill pela mesma fórmula |

### 17.9 O que ficou aberto

1. **F ainda não tem regra própria** — F · Externo é clone de A · Direto. Quando
   o time definir o que o diferencia, é uma linha na matriz.
2. **Subdivisões do custo A no nível do item** (a aba `CUSTO A` da planilha, com
   `FORNECEDOR`, `MÚTUO`, `IMPOSTO NF`, `VALOR CALIFORNIA`) é modelo de dados
   novo e ficou para uma entrega própria.

---

## 18. Entrega 17 — Cidade e Regional editáveis na abertura, e o modal inteiro na tela

**Data:** 2026-08-12 · **Origem:** pedido direto do time sobre print do
modal "Enviar job para abertura". Sem handoff de design.

Dois pedidos, um modal: os campos Cidade e Regional deviam continuar
pré-preenchidos mas voltar a aceitar edição, e o formulário devia caber
inteiro ao abrir.

⚠️ **A regra não mora aqui.** Está em
[`docs/decisions/005-cidade-e-regional-na-abertura.md`](docs/decisions/005-cidade-e-regional-na-abertura.md).
Esta seção registra o que mudou no código e como foi medido.

### 18.1 O que reverteu da Entrega 11

A seção 12.6 tinha travado **cinco** campos e tirado os cinco do
`aberturaJobSchema` e do `FormData`. Agora são **três**: produto (do
projeto), GP e produtor (do orçamento) — esses o servidor continua
relendo do banco e o modal continua só exibindo em `<Travado>`.

Cidade e Regional voltaram a ser campos de formulário: saíram de
`HerdadosJob` (que os mantém só para o modo somente leitura, onde valem
os valores congelados no job) e entraram em `DadosJob` como `cidadeId`,
`cidadeNome` e `regionalId`.

### 18.2 Três decisões que o time respondeu antes de codar

| Pergunta | Resposta |
|---|---|
| Editar cidade/regional afeta o orçamento? | **Grava também no orçamento**, junto com nome e datas. Orçamento e job nunca divergem. |
| Quais regionais aparecem? | **Só as do projeto** (`projeto_regionais`), igual ao formulário de orçamento. |
| Como escolher a cidade? | **Combobox com busca no servidor** — o `cidade-combobox.tsx` que estava órfão. |

### 18.3 O que o servidor confere

Campo editável no HTML não é garantia — quem posta o form não é obrigado
a respeitar a lista que a tela mostrou. `enviarJobParaAbertura` valida
`cidade_id`/`regional_id` como uuid no Zod e, em paralelo com a busca do
produto, confere que a cidade existe no tenant e que a regional está em
`projeto_regionais` do projeto do orçamento. As duas falhas devolvem
`fieldErrors` no campo certo, e nada é gravado.

É a mesma checagem que `assertRegionalEGpDoProjeto` faz no formulário de
orçamento (seção 12.4) — só que aqui feita direto na action, porque o
payload é outro.

O aviso âmbar de "complete o cadastro antes de abrir o job" perdeu Cidade
e Regional: não faz sentido travar o botão por algo que o usuário resolve
na própria tela. Produto, GP e produtor continuam lá.

### 18.4 A altura: o `62vh` era o vilão, mas não sozinho

O diálogo já era `max-h-[92vh]`, mas o miolo tinha `max-h-[62vh]` **fixo**
— ele cortava o formulário mesmo com tela sobrando. A correção estrutural
foi transformar o diálogo em `flex flex-col` (`max-h-[97vh]`) com o miolo
em `grid min-h-0 flex-1 overflow-y-auto`, e `shrink-0` no cabeçalho e no
rodapé. Assim o formulário ocupa toda a altura disponível e, onde não
couber, só o miolo rola.

⚠️ **Só isso não resolveu.** Medido num viewport de 970 px (≈ o do print
do time), o conteúdo pedia 815 px e o miolo oferecia 722. Faltavam ~93 px
que nenhum `vh` a mais entregaria sem colar o diálogo nas bordas. Foram
recuperados apertando medidas, sem tirar campo nem texto:

| Onde | De | Para |
|---|---|---|
| `gap-y` do miolo | `4` | `3` |
| padding do miolo | `p-6` | `px-6 py-4` |
| padding do cabeçalho | `p-6` | `px-6 py-5` |
| padding do rodapé | `py-4` | `py-3` |
| `space-y` do `<Campo>` | `2` | `1.5` |
| card de fechamento | `py-3` / `mt-2` | `py-2.5` / `mt-1.5` |
| Observações | `rows=3`, `min-h-[84px]` | `rows=2`, `min-h-[68px]` (segue `resize-y`) |

### 18.5 Verificação

Feita no navegador contra a versão aprovada do **PEVETE-0001/26-04**
(projeto com 2 regionais, sem job ativo), medindo o DOM em vez de
confiar em screenshot:

- campos abrem preenchidos com o orçamento (Salvador / SP) e editáveis;
- o select lista exatamente as 2 regionais do projeto (NE, SP), e trocar
  reflete no estado do `<FluxoAbertura>`;
- o combobox de cidade abre com as cidades do servidor e a troca sobe
  para o pai;
- "Confirmar dados" marca só as três datas vazias — Cidade e Regional
  contam como preenchidas;
- **rolagem 0 px** num viewport de 970 px, inclusive com as três
  mensagens de erro na tela, que é o estado mais alto do formulário. Em
  820 px o miolo rola 146 px e o rodapé continua visível;
- modo somente leitura (JOB-0009): Cidade e Regional voltam a `<Travado>`
  com o que ficou congelado no job.

`tsc --noEmit` e `next lint` limpos.

⚠️ **O caminho de gravação não foi executado.** Confirmar o envio criaria
um job de verdade — o `next dev` desta máquina escreve em produção (seção
4, e item 5 dos próximos passos). O `UPDATE` no orçamento e o `INSERT` do
job com os valores do formulário estão implementados e conferidos por
leitura, não por execução.

## 19. Próximos passos

1. **Carga completa de cidades do IBGE** — hoje só Salvador e São Paulo. Formato acordado: `Salvador-BA` num campo só, sem coluna `uf`. É só uma migration de INSERT: o schema e a busca já estão prontos (Entrega 8). Fonte: `https://servicosdados.ibge.gov.br/api/v1/localidades/municipios`. Ao carregar, reconciliar as 2 linhas atuais, que estão sem o sufixo de UF, e os jobs que já gravaram `Salvador`/`São Paulo`.
2. **Exibir as observações do job** — `jobs.observacoes` grava desde a Entrega 9 mas nenhuma tela lê. Entra junto com o refino da tela de abertura do financeiro, onde ela faz sentido: é contexto para quem abre. Enquanto isso, o dado é write-only.
3. **Remover a server action `criarJob`**, órfã desde a Entrega 8. Avaliar junto os campos `posicao_hierarquia` e `job_pai_id` do `jobSchema`, que provavelmente ficam sem uso.
4. **Rotacionar o PAT do Supabase.** O `.mcp.json` esteve versionado no commit `69c521d` e foi removido em `65da0b2`; remover do tracking não apaga do histórico. O repositório inteiro, incluindo o arquivo, também foi enviado ao projeto do Claude Design. O token segue legível nos dois lugares.
5. **Ambiente de desenvolvimento separado no Supabase** — hoje `next dev` escreve em produção (ver seção 4). Ficou evidente na Entrega 8: o teste de ponta a ponta criou o JOB-0003 direto na base real. As migrations em `supabase/migrations/` recriam o schema inteiro.
6. **Caminhos não exercitados do fluxo de abertura** — a verificação da Entrega 8 cobriu só o caminho feliz. Faltam: rejeição pelo financeiro, cancelamento de aprovação com job existente, e abertura para cliente sem produto cadastrado (a mensagem existe mas nunca rodou).
7. **Fase 2 da edição inline** (fora de escopo agora): alça de arrastar/preencher, seleção de intervalo, copiar/colar de planilha, navegação por teclado entre células, `⌘Z` global.

**Resolvido desde a última revisão:** o modo `readOnly` da Entrega 2 ganhou prova de execução (v1 do ORC-0003 aprovada, grade travada); os `console.log` de timing temporários saíram no commit `3021cff`; e a criação de projeto de ponta a ponta (item 6 da lista anterior) foi exercitada na Entrega 11 — ver seção 12.8.

**Aberto pela Entrega 11:** ver os três pontos da seção 12.9.

**Aberto pela Entrega 13:** ver os três pontos da seção 14.9 — todos
menores. A divergência de tipo entre a versão e a cópia do job, achada
durante a entrega, foi resolvida nela mesma (seção 14.8).

**Resolvido pela Entrega 13:** a parte 2 do BV que a Entrega 12 deixou em
aberto — botão na planilha do job, destaque de BV sem fornecedor e o
fluxo de confirmação (com o envio ainda desabilitado, à espera do módulo
de faturamento).

**Aberto pela Entrega 14:** ver os três pontos da seção 15.12. O item 2
(dados de teste no TESTE-0001/26) é o único que pede ação imediata do
time; os outros dois são limitações conhecidas e documentadas.

---

## 16. `A · Repasse` passou a aceitar BV (2026-08-13)

> ⚠️ **Reverte a regra da Entrega 12/13.** Naquelas entregas o BV existia
> só em `A` e `D`, e a decisão 003 dizia explicitamente que o
> `A · Repasse` não tinha BV. Passou a ter, confirmado com o time em
> 13/08/2026.

### Efeito nesta tela

Um só: **a linha de tipo `AR` agora mostra a pílula de BV**, exatamente
como `A` e `D` — "Adicionar BV" / "Abrir BV", mesmo formulário, mesmo
ciclo de vida de situação, mesma trava de edição depois de enviado ao
financeiro.

**A pílula não se divide aqui.** A calha dividida (BV │ PP) do design
`Job - A com Repasse - BV e PP.dc.html` é da planilha do **job**: a PP
nasce do realizado (`pedidos_compra` referencia `job_itens_realizado`) e
no orçamento nada disso existe ainda. Decisão do time, 13/08/2026.

Nada mais mudou na tela: nem colgroup, nem larguras, nem a reserva de
`pr-[154px]`, nem o card de Totais, nem qualquer número do fechamento.

### Consequências automáticas que valem conferir

Tudo o que já lia `aceitaBV()` passou a incluir `AR` sozinho, e isso é o
comportamento desejado:

- mudar o tipo de um item de `A` para `AR` **não cancela mais** o BV
  lançado (antes cancelava, porque `AR` saía da lista);
- os editores multi-jobs e agregado aceitam BV em `AR`;
- as mensagens de erro passaram de "tipo A ou D" para "tipo A,
  A · Repasse ou D".

### Onde está a regra

`TIPOS_COM_BV` em `lib/calculos/versao-totais.ts` e o trigger
`bv_exige_item_com_bv` no Postgres (`20260813000001_bv_aceita_a_repasse.sql`).
Os dois precisam andar juntos — mudar um sem o outro deixa a tela
oferecendo um BV que o banco recusa.

O resto da história — por que `AR` tem as duas coisas, e por que "tem BV"
e "sai do caixa da California" viraram duas perguntas separadas — está na
decisão 003 e na seção 30 do `HANDOFF_JOBS.md`.

---

## 17. Nome da versão calculado e V1 automática (2026-08-13)

> ⚠️ **Duas coisas que a tela fazia deixaram de existir**: o nome da
> versão não é mais digitável, e criar orçamento não leva mais para a
> lista de versões vazia. A regra está na
> [decisão 007](docs/decisions/007-nome-da-versao-e-v1-automatica.md).

### Nome da versão

Passou a ser `{orcamentos.nome} - V{numero_versao}` — "Bebedouros SP -
V2" —, calculado na leitura por `nomeVersao()` em `lib/nome-versao.ts`.

Saíram da tela: o **título inline editável** da versão (o arquivo
`versao-titulo-inline.tsx` foi removido) e o campo **"Nome da versão"**
dos drawers de edição e de nova versão. Saiu também do servidor: `nome`
não está mais no `versaoSchema` nem nos extratores de
`versoes/actions.ts`, então um form que mande o campo é ignorado.

A coluna `versoes_orcamento.nome` **continua no banco** com o conteúdo
antigo. As 20 versões que tinham nome próprio — 11 delas aprovadas —
passaram a exibir o nome calculado, por decisão do time: regra única, sem
exceção para versão aprovada.

Telas atualizadas: lista de versões, título da versão, "Versão aprovada"
na tela do job, cabeçalho da planilha do realizado e o XLSX exportado. O
rótulo curto `v1`/`v2` **não** mudou — é referência de número, não nome.

### V1 automática

`criarOrcamento` passou a criar a v1 em rascunho e redirecionar para a
planilha dela, em vez de `/orcamentos/[projetoId]/[orcId]`. A v1 nasce
com honorários do cadastro do cliente, BRL, câmbio 1 e **sem alíquota**
(decisão 006 — quem cobra é a aprovação).

⚠️ **2026-09-03: a v1 nasce com a alíquota padrão de 19,53%**
(decisão 044). A exigência da 006 continua valendo na aprovação — o que
mudou é que a versão já chega com a alíquota da maioria dos jobs
escolhida, em vez do 0 que o seletor lia como "em branco". Vale para toda
versão que nasce do zero: v1 do orçamento novo, orçamentos novos do editor
multi e da visão agregada (`PARAMETROS_PADRAO`) e o drawer "Nova versão".
**A versão criada pelo "Importar planilha" da tela da versão é a exceção e
nasce zerada**, para obrigar a escolha manual: vem de planilha avulsa e não
tem vigente de onde herdar. A importação da planilha única do projeto
**herda o imposto da vigente**, como sempre fez (reconfirmado em
04/09/2026), e "Duplicar" segue copiando a da origem.

Falhando a leitura dos honorários, a v1 não é criada e o destino volta a
ser a tela do orçamento, com log no servidor: versão com base de
honorários errada produz fechamento errado em silêncio, e voltar para o
formulário criaria orçamento duplicado.

A função vive em `orcamentos/[projetoId]/actions.ts` e **não** reusa
`criarVersao`: aquela é a porta do formulário, com validação de status e
`redirect` próprio, e chamá-la de dentro significaria capturar o redirect
dela para descartar.

### Verificado no fluxo real

Criado o orçamento **TESTE-0002/26-02 · "TESTE Claude - fluxo V1"** no
projeto TESTE-0002/26 (Paraquedas), com autorização do time:

| Verificação | Resultado |
|---|---|
| Destino após criar | `/orcamentos/…/…/versoes/4206ebfa…` — a planilha da v1 |
| Título da versão | `TESTE Claude - fluxo V1 - V1` |
| Versões criadas | exatamente 1, `numero_versao = 1`, status `rascunho` |
| Alíquota | `0.000000` — não escolhida |
| Honorários | `12.000`, vindos do cadastro do cliente |
| Coluna `nome` | `null` — nada foi gravado |
| Barra de aprovação | "Aprovar versão" **desabilitado**, com "Escolha a alíquota de impostos da versão antes de aprovar" |
| Lista de versões do Bebedouros | `Bebedouros SP - V2` e `Bebedouros SP - V1` (a v2 se chamava "V Teste") |
| Export XLSX | HTTP 200, content-type de xlsx |

`tsc --noEmit`, `next lint` e `npm run build` limpos.

⚠️ **Dado de teste deixado no banco**: o orçamento `TESTE-0002/26-02` e a
v1 dele. Criados com autorização para exercitar o fluxo; remover quando
não forem mais úteis.

### 17.1 Importar planilha na tela da versão (2026-08-13)

> ⚠️ **Ação destrutiva nova.** O "Importar planilha" da tela da VERSÃO
> apaga grupos, itens e os BVs deles. O da tela do ORÇAMENTO não mudou —
> continua criando v+1. Regra completa no adendo da
> [decisão 007](docs/decisions/007-nome-da-versao-e-v1-automatica.md).

Botão ao lado do "Exportar", escondido em versão congelada e desabilitado
quando a versão já gerou job. Reusa `ImportarPlanilhaDrawer` com
`modo="sobrescrever"`: mesmo upload, mesmo preview, mais um passo de
confirmação que mostra em número o que será apagado.

**Testado de ponta a ponta** com uma planilha real (`orcamento-teste.xlsx`,
baixada do bucket de importações) na v1 do TESTE-0002/26-02:

| Passo | Resultado |
|---|---|
| 1ª importação (versão vazia) | aviso diz "Esta versão está vazia — nada será apagado"; grava 2 grupos / 4 itens |
| Cenário montado | alíquota posta em 19,53% e 1 BV lançado no item tipo A |
| 2ª importação | aviso conta **− 2 grupos, − 4 itens, − 1 BV** |
| Depois de confirmar | 2 grupos / 4 itens (**substituiu**, não somou) |
| BV | **0 restantes** — foi em cascata, como decidido |
| Alíquota | **19,53% preservada** |
| Registro | 2 linhas em `orcamento_importacoes`, 2 eventos `versao_orcamento.sobrescrita_por_importacao` |

⚠️ **Não exercitado**: a trava de versão com job aberto. O caminho existe
nas duas camadas (botão desabilitado + recusa na action), mas exercitá-lo
exigiria abrir um job sobre uma versão de teste e depois cancelá-lo.

## 20. Entrega 18 — Funil comercial nas listas, Valor do Job e GPs Responsáveis (2026-08-17)

**Origem:** plano local de alterações de telas (Grupo A), com as decisões
do Tiago de 16-17/08. O plano fica em `planos-locais/` (gitignorado, como
as referências de design). Regra de negócio na
[decisão 010](docs/decisions/010-funil-comercial-do-orcamento.md).
**Commits:** `d078f8a` (lista de projetos) · `63c258f` (formulário de
projeto) · `9018e3a` (detalhe do projeto).

Três telas, um módulo novo:

1. **`lib/calculos/funil.ts` (novo)** — fonte única do funil comercial:
   `estagioFunil`, `estagioFunilLabel`, `estagioFunilBadgeClasses`,
   `escolherJobDoFunil`. Semântica completa na decisão 010.
2. **Lista de projetos** (`page.tsx` + `projetos-list.tsx`): célula Nome
   perde os selos "N aprovado(s)"/"N job(s)"; três colunas novas depois
   de Orçamentos — **Aprovados · Enviados · Abertos** — mutuamente
   exclusivas, zero renderizado como travessão discreto. A query de
   `jobs` (`orcamento_id, status, created_at` por `projeto_id`) entrou no
   `Promise.all` existente; sem embed.
3. **Formulário de projeto** (`projeto-form.tsx`): rótulo "Responsáveis"
   → **"GPs Responsáveis"**, placeholder → "Selecione um ou mais GPs".
   Só strings — identificadores (`responsavel_ids` etc.) e a lista de
   membros oferecida ficaram como estavam (decisão explícita).
4. **Detalhe do projeto** (`[projetoId]/page.tsx` + `orcamentos-list.tsx`):
   coluna **"Valor do Job"** entre Fim previsto e Versões (versão
   aprovada > mais recente > travessão; `calcularTotaisVersao().valorJob`,
   a mesma conta do fechamento) e coluna Status trocada pelo **badge de
   estágio do funil**. Itens buscados só das versões-alvo, em 3 colunas
   (`versao_orcamento_id, tipo_custo, total_orcado`).

**Verificação no navegador** (dev server, sessão real): contagens do
funil cruzadas com SQL em NOV-0002/26 e TESTE-0001/26 — job `encerrado`
contando em Abertos, rascunho/recusado fora do funil; "Valor do Job" da
lista batendo com o fechamento da versão (R$ 11.200,00 nos dois lugares
em TESTE-0001/26-03); formulário de projeto usado de ponta a ponta.
`next lint` e `npm run build` limpos nos três commits.

⚠️ **Dado de teste deixado no banco** (autorização permanente do Tiago,
17/08): projeto **TESTE-0003/26 · "Teste Alterações"** com os orçamentos
`-01` (rascunho), `-02` e `-03` (aprovados, alíquota 19,53%). Substituem
o caso a caso do TESTE-0002: são a base dos testes das próximas entregas
do plano local e só devem ser removidos quando o plano terminar. O
registro vivo (ids, estágio de cada um, o que cada um reserva) fica na
seção "Registro de testes" do plano local.

## 21. Entrega 19 — Editor multi-jobs: novo no topo, orçado zerado bloqueia, categoria obrigatória (2026-08-17)

**Origem:** plano local de alterações de telas (Grupo B, Tela 1.4), com
as decisões do Tiago de 16/08. Regra do orçado zerado na
[decisão 011](docs/decisions/011-orcado-obrigatorio-para-salvar-e-aprovar.md).

Três alterações independentes:

1. **Orçamento novo aparece no TOPO da lista** (`multi/editor-multi-jobs.tsx`).
   O array `jobs` continua em ordem de criação — é ela que gera os
   códigos (`-01` é sempre o mais antigo) e o payload do salvamento; só a
   renderização inverte, via `jobsExibicao` (par `{ job, indice }` com o
   índice original para `codigoPrevisto`). O card de Totais segue a mesma
   ordem invertida, com o código original por linha. `indiceImportando` e
   o texto do dialog (`codigoPrevisto(jobs.length)`) não mudaram porque
   já usavam o índice/tamanho do array original.
2. **"Salvar orçamentos" bloqueia com R$ unitário ORÇADO zerado** —
   decisão 011. Cliente: `itensComOrcadoZerado` varre jobs → grupos →
   itens e o erro nomeia `orçamento · grupo · item`. Servidor: mesma
   checagem no loop de validação de `salvarOrcamentosDoProjeto`
   (`multi/actions.ts`), no padrão `${rotulo} · ${grupo.nome}: ...`.
   **Planejado zerado salva normalmente.** Escopo: só o editor multi e
   sua action — o agregado ficou de fora de propósito (ver decisão).
3. **Categoria do orçamento de job passou a obrigatória** — vale para
   `/orcamentos/[projetoId]/novo` e para o dialog do editor multi (mesmo
   `orcamento-form.tsx`). `orcamentoSchema.categoria_id` virou
   `z.string().uuid("Selecione a categoria.")` (banco continua nullable
   pelo legado, como os obrigatórios de 06/08); o Select perdeu a opção
   "Sem categoria" e ganhou placeholder "Selecione a categoria" +
   asterisco; `DadosOrcamento.categoria_id` passou de `string | null`
   para `string`. **Consequência assumida:** orçamento antigo sem
   categoria passa a exigir a escolha ao ser editado no drawer.

**Verificação no navegador** (dev server, sessão real, projeto
TESTE-0003/26): ver seção "Registro de testes" do plano local. `next
lint` e `npm run build` limpos.

## 22. Entrega 20 — Tela da versão: grupo automático na v1, Status fora do drawer, aprovação exige orçado (2026-08-17)

**Origem:** plano local de alterações de telas (Grupo B, Tela 1.5).
Regra do orçado na
[decisão 011](docs/decisions/011-orcado-obrigatorio-para-salvar-e-aprovar.md);
o grupo automático é adendo datado na
[decisão 007](docs/decisions/007-nome-da-versao-e-v1-automatica.md).

Três alterações:

1. **A v1 criada junto do orçamento já nasce com o grupo "Novo grupo"**
   (`criarVersaoInicial` em `[projetoId]/actions.ts`): insert em
   `versoes_orcamento_grupos` com ordem 1, mesmo nome default do "Criar
   planilha" do multi. A tela da versão abre com a linha "Novo item"
   pronta. Falha no insert loga e segue (usuário cria o grupo na mão);
   item vazio não é criado. "Nova versão" e "Duplicar versão" intactos.
2. **O drawer "Editar dados da versão" perdeu o campo Status** — o status
   da versão passou a ser 100% do sistema (aprovada → aprovação;
   substituída → cascata; cancelada → `cancelarVersao`). No servidor,
   `extractVersaoPartial` **ignora** `status` vindo do FormData (mesmo
   padrão do `nome`), então bypass do form não altera nada. `criarVersao`
   continua nascendo "rascunho". `VERSAO_STATUS_EDITAVEIS` segue exportado
   em `lib/types.ts` (o `versaoSchema` de `criarVersao` ainda o usa), mas
   nenhuma tela oferece mais o campo.
3. **Aprovar versão bloqueia com R$ unitário orçado zerado** — decisão
   011. `bloqueioAprovacaoVersao` ganhou `qtdItensOrcadoZerado` (mensagem
   única para botão e servidor); `aprovarVersao` conta os zerados numa
   terceira query do mesmo `Promise.all` (`.eq("valor_unitario_orcado",
   0)`); a page passa a contagem ao `FluxoAbertura`, que desabilita o
   botão com o motivo no `title`. **Planejado zerado não bloqueia.** As
   checagens anteriores (alíquota, ≥1 item, ≥1 item com valor)
   permanecem.

**Nota (falso alarme investigado em 16/08):** os honorários do cliente
SÃO gravados corretamente na v1; o que bloqueava aprovação era a alíquota
nascendo em 0% — comportamento correto por decisão 006, mantido como
está. Nenhuma mudança em `lib/impostos.ts` ou na exigência da alíquota.

**Verificação no navegador** (dev server, sessão real, projeto
TESTE-0003/26): alterações 1 e 2 conferidas de ponta a ponta; da
alteração 3, a cadeia de bloqueios foi vista ativa, mas a mensagem
específica do orçado zerado (caso misto: item com valor + item zerado)
ficou para a **etapa final de testes** — decisão do Tiago de 17/08:
a partir do Grupo B, a conferência completa no navegador é consolidada
numa rodada única ao fim do plano de alterações. Detalhes na seção
"Registro de testes" do plano local. `next lint` e `npm run build`
limpos.

## 23. Entrega 21 — Contato de cobrança na abertura do job e "Descritivo do Job" (2026-08-17)

**Origem:** plano local de alterações de telas (Grupo C, Tela 1.6), com as
decisões do Tiago de 17/08. Regra na
[decisão 012](docs/decisions/012-contato-de-cobranca-do-job.md).
**Primeira migration do plano:** `20260817000001_jobs_contatos.sql`.

Três alterações nos dois modais do envio de job
(`enviar-job-modal.tsx` e `confirmar-envio-modal.tsx`):

1. **"Observações" virou "Descritivo"** no formulário e na conferência, e
   **"Descritivo do Job"** nas duas telas do financeiro que leem o mesmo
   dado — `abertura-de-job/conferencia-dialog.tsx` (diálogo de conferência
   da fila) e `financeiro/jobs/[jobId]/page.tsx` (detalhe do job). O
   rótulo unificado nas duas pontas foi decisão do Tiago nesta sessão: era
   o mesmo campo com dois nomes. **A coluna segue `jobs.observacoes`**, e
   com ela o campo do form, o schema Zod e `OBSERVACOES_MAX` — mudou o
   rótulo, não o dado. O comentário defasado na action (que dizia que o
   financeiro ainda não lia o campo) foi corrigido.
   ⚠️ **2026-09-03: o Descritivo virou obrigatório** (decisão 043), e só
   neste modal — nas telas do financeiro ele continua sendo leitura. A
   coluna `jobs.observacoes` segue nullable: 27 dos 30 jobs foram enviados
   sem descritivo e um NOT NULL exigiria backfill.
2. **Seção "Contato de cobrança"** entre a linha GP/Produtor e o card de
   Fechamento da versão: grid de 3 colunas (Nome · Número · E-mail) +
   lixeira por linha, botão "+ Adicionar contato" abaixo. Nome e e-mail
   obrigatórios, número opcional, ao menos uma linha para enviar. Usa o
   `Campo` e o `Input` já existentes do modal, com o asterisco vermelho
   padrão — nenhum componente ou badge novo. A lixeira desabilita quando
   sobra uma só linha. No modo somente leitura ("Ver dados do job") os
   contatos gravados aparecem travados; job anterior a esta entrega mostra
   "— nenhum contato registrado".
3. **Contatos na conferência**, entre "Valor total" e o Descritivo: nome
   na linha, e-mail (e número, quando houver, separado por " · ") logo
   abaixo em fonte menor e `text-muted-foreground`. Sem chip e sem
   tooltip.

**Banco (mudança aditiva, ciclo do `docs/FLUXO-BANCO.md` completo):** tabela
nova `jobs_contatos` — `tenant_id`, `job_id` (`on delete cascade`), `tipo`
(CHECK `'cobranca' | 'pagamento'`; a aplicação grava só `'cobranca'`),
`nome`, `numero` (nullable), `email`, `ordem`, timestamps com trigger
`set_updated_at`, `created_by`. RLS ligada com as três policies via
`public.is_tenant_member(tenant_id)`, GRANT `select, insert, update` para
`authenticated` e **nada para `anon`**; índices `(job_id, ordem)` e
`(tenant_id)`. Sem GRANT de `delete` de propósito — ver decisão 012.
`JobContato` e `JobContatoTipo` escritos à mão em `lib/types.ts`, no mesmo
commit.

**Onde a obrigatoriedade mora:** `faltamCampos` no modal (destaca a linha
torta e desabilita "Confirmar dados") e `contatos_cobranca` em
`aberturaJobSchema` — regra crítica não vive só no front. Os contatos
viajam como JSON num campo do FormData; `parseContatos` na action faz o
parse e payload ilegível cai na mensagem "Informe ao menos um contato de
cobrança.". O insert é em bulk, depois da cópia da planilha e antes do
`status = 'job_criado'` do orçamento; falha segue o padrão das falhas
parciais ("Job criado, mas os contatos não foram gravados. Avise o
suporte."). O audit de `job.enviado_para_abertura` ganhou
`qtd_contatos_cobranca` — a quantidade, sem nome nem e-mail: dado pessoal
do cliente não precisa ser duplicado no log.

**Leitura sem custo novo:** os contatos do job já enviado entram na
**segunda onda** de queries da página da versão (a que já dependia de
`orcamento.projeto_id`), e só quando existe job — nenhum round-trip a mais
no caminho comum.

**Verificação:** `tsc --noEmit` e `next lint` limpos; migration aplicada e
conferida pelo MCP (colunas, FKs, CHECKs, RLS, policies, GRANT, índices,
trigger, advisors). A conferência no navegador segue consolidada na etapa
final de testes do plano.

---

## 24. Entrega 22 — Categoria do job nos modais de envio (2026-08-19)

**Origem:** pedido do Tiago de 19/08. Regra na
[decisão 019](docs/decisions/019-categoria-do-job.md).

Os **dois** modais do envio ganharam a **Categoria**, sempre entre o
Produto e o par Cidade/Regional. O valor é a categoria do orçamento de
origem — `categorias_dominio`, escopo `orcamento` —, a mesma que o
financeiro recebe pré-selecionada na abertura.

1. **`confirmar-envio-modal.tsx`** ("Tem certeza que quer enviar esse job
   para a abertura?") — linha nova no card de resumo, entre "Produto" e
   "Cidade · Regional".
2. **`enviar-job-modal.tsx`** ("Enviar job para abertura") — campo
   travado, com o apoio "Cadastrada no orçamento.", irmão do Produto.

**A grade do formulário mudou de forma por causa disso.** Produto, Cidade
e Regional dividiam uma linha de 3 colunas; a Categoria tinha de entrar
**entre** o Produto e as outras duas (decisão do Tiago), e Cidade e
Regional não podem se separar — as regionais oferecidas dependem da
cidade. Então Produto e Categoria passaram a ocupar **uma linha cada**,
com dois espaçadores `hidden md:block` fechando cada linha, e Cidade +
Regional descem juntas para a linha seguinte. No mobile a grade já era de
uma coluna e os espaçadores somem.

O dado entra por `HerdadosJob.categoriaNome`, ao lado de produto, GP e
produtor: campo herdado, exibido, não editável nestes modais. Quem o
preenche é a página da versão, que passou a embedar
`categoria:categorias_dominio(nome)` na query do orçamento que **já
existia** — sem round-trip novo.

**Herdado, e sempre do orçamento.** Mesmo com job já enviado (modo "Ver
dados do job"), a linha mostra a categoria do orçamento, não a de
`jobs.categoria_id`: esta tela é a visão da produção, e a do job só passa
a existir depois que o financeiro abre — podendo inclusive ser outra, se
ele trocar.

**Não entrou em `herdadosIncompletos()`:** orçamento antigo sem categoria
não bloqueia o envio, só mostra "— não informada". Categoria é
obrigatória no orçamento desde 17/08, então o caso é residual.

**Verificação:** `tsc --noEmit` e `next lint` limpos. Exercitado no
navegador em TESTE-0003/26-06 · Teste B3 (categoria **Extra**, diferente
das demais do projeto de propósito, para provar que o valor é lido do
orçamento): a linha saiu "Categoria · Extra". Parado antes de "Sim,
enviar job" — conferido pelo MCP que o orçamento segue com 0 jobs.


---

## ⚠️ 21/08/2026 — o BV desconta do planejado, e `A`/`D` perderam o planejado próprio

Handoff de design: `Job - A com Repasse - BV e PP.dc.html`, telas **4a** e
**3b**. Regra completa em `docs/decisions/022-bv-liquido-e-realizado-por-pp.md`.

### `A` e `D` não digitam mais o planejado

Nesses dois tipos o cliente paga o fornecedor diretamente, então a agência
não tem custo próprio a planejar: o custo É o orçado. As três células do
PLANEJADO deixaram de abrir e passaram a espelhar as do ORÇADO — e o Tab
**pula** por cima delas, senão a navegação morreria numa célula que não
abre.

`AR` ficou de fora de propósito: lá o principal passa pela California e há
custo a planejar de verdade.

Quem garante o espelho é o trigger `planejado_espelha_orcado`, no
Postgres, e **não** a Server Action: são seis caminhos de escrita
chegando em `versoes_orcamento_itens` (célula, linha nova, drawer, os dois
pontos da importação, "Salvar orçamentos" do multi e o agregado).
`atualizarCampoItem` ficou só com a recusa, que é o que devolve uma
mensagem em português em vez de um erro de banco.

### A chave Bruto ⇄ Líquido

Uma por página, na barra ao lado de "Recolher todos". Em Líquido o Total
do PLANEJADO mostra o custo sem o BV, com a dedução em sub-linha na célula
e no subtotal do grupo. O ORÇADO não muda.

`GruposSection` e `TotaisCard` passaram a sair de um componente client só
(`PlanilhaVersao`): eles eram irmãos renderizados direto pela página, e o
estado da chave não tinha onde morar. Os editores de rascunho (multi e
agregado) ganharam a mesma chave, uma por página.

### O BV congela na aprovação

`aprovarVersao` grava `bv_liquido_planejado` em cada item. Depois da
aprovação o BV continua editável — mas na planilha do JOB —, e o
planejado **não** pode acompanhar: ele é o compromisso que o financeiro
confere e abre. O valor novo só reaparece no realizado, e só quando
confirmado.

Falhar ao congelar não aborta a aprovação: sem o snapshot a conta cai no
cálculo ao vivo, que dá o mesmo número enquanto ninguém mexer no BV.
Derrubar uma aprovação por isso seria pior que o defeito.

### O formulário do BV

Situação saiu do corpo e virou pílula no canto direito do cabeçalho. O
corpo termina em **Impostos** (alíquota da versão, leitura) e **BV
líquido** — o número que a planilha desconta. O botão **Confirmar** foi
liberado: ele nascia desabilitado por "o módulo de faturamento ainda não
existe", e não é verdade há tempo. Confirmar coloca o BV em
`vw_faturamento_pendente`, e ele aparece na aba Faturamento do contas a
receber com chip de origem **BV**; a baixa do último título o move para
`recebido`. Confirmar É o envio para faturamento — ver decisão 022, §8.

Os mini-blocos passaram a ler `_planilha/blocos.ts`. Eles tinham paleta
própria, com o **PLANEJADO em azul** — herança de antes de 11/08, quando o
azul era dele. O formulário contava outra história que a planilha atrás.

### Verificação

`tsc --noEmit`, `next lint` e `npm run build` limpos.

**Conferência logada no navegador, 21/08/2026** — versão em rascunho
TESTE-0003/26 · Teste B2, com um item `A`:

- as três células do PLANEJADO **não abrem** para edição (`cursor-pointer`
  ausente), enquanto as do ORÇADO abrem normalmente;
- mudar o orçado de R$ 200,00 para R$ 250,00 arrastou o planejado junto —
  na tela e no banco. Revertido para R$ 200,00;
- a chave alterna os rótulos: o ORÇADO segue "Total" e o PLANEJADO vira
  "Total líquido", com o subtotal em "Subtotal do grupo · líquido (− BV)";
- o **editor agregado** do mesmo projeto mostra a chave na barra de cima.
  O editor **multi** nasce sem orçamento nenhum, e aí não há planilha para
  alternar — a chave só aparece com ao menos um card.

O formulário do BV foi conferido pela planilha do JOB-0010, no item
"Sinalização" (BV de R$ 15,00, alíquota 19,54%): pílula **A negociar** no
canto direito do cabeçalho, **Impostos 19,54% · − R$ 2,93**, **BV líquido
R$ 12,07**, e o **Confirmar habilitado**. Os três mini-blocos leem
`blocos.ts` — PLANEJADO em verde `#3f8a70`, o azul que estava lá era do
ORÇADO. Fechado sem salvar.

Zero erros de console e zero rolagem horizontal em todas as telas.


---

## ⚠️ 21/08/2026 — o recolher de grupo virou componente compartilhado

O `GruposSection` mantinha a própria máquina de estado do recolher (um
`Set` de fechados, o `alternarTodos` e o botão). Quando o recurso foi
levado para a planilha do job, a conferência do financeiro e a visão
agregada, ela virou fonte única em
`app/(app)/_planilha/recolher-grupos.tsx` (`useGruposRecolhiveis` +
`BotaoRecolherTodos`), e o orçamento passou a consumi-la.

**Nada mudou no comportamento desta tela** — mesmo botão, mesmo rótulo
alternando, mesmo chevron, mesmo subtotal visível ao recolher. O que
mudou é onde a lógica mora: quatro cópias divergiriam na primeira
correção, como as cores dos blocos já divergiram uma vez.

**Verificação:** conferido logado que a tela da versão não regrediu — 7
linhas de item → 2 ao recolher, rótulo alternando, "ocultos" no contador
e subtotal preservado.


---

## ⚠️ 21/08/2026 — os editores de rascunho ganharam o "Recolher todos"

Ficaram de fora da primeira passada e a conferência pegou: os editores
multi e agregado tinham o **chevron** por grupo, mas não o botão. O
`GrupoRascunhoCard` guardava o `aberto` em estado LOCAL, então nenhum
botão pai conseguia comandá-lo.

O estado subiu para o `JobRascunhoCard`, que é quem conhece todos os
grupos daquele orçamento — e é lá que o botão mora, ao lado de "Novo
grupo". Cada card de orçamento é uma planilha própria (grupos e subtotal
seus), a mesma escolha feita na visão agregada.

**Verificação:** conferido logado no editor multi de TESTE-0003/26,
criando um card de rascunho "Teste Multi" com uma planilha: a chave Bruto
⇄ Líquido aparece assim que existe um card, o "Recolher todos" aparece
assim que existe um grupo, e recolher esconde as linhas mantendo o
subtotal. Descartado com "Cancelar" — conferido pelo MCP que nenhum
orçamento foi gravado.


---

## ⚠️ 21/08/2026 — a tela da versão deixou de existir: as versões viraram abas do orçamento

Handoff `Orcamento - Versoes em Abas.dc.html`. A regra completa está em
[`docs/decisions/023-versoes-em-abas-na-tela-do-orcamento.md`](../decisions/023-versoes-em-abas-na-tela-do-orcamento.md)
— aqui fica só o que muda para quem já conhecia as duas telas.

**As entregas 1 a 22 acima descrevem a tela da versão como uma página
própria, em `/orcamentos/[projetoId]/[orcId]/versoes/[versaoId]`. Ela não
é mais.** Os componentes continuam todos no mesmo lugar no disco (a pasta
`versoes/[versaoId]/` não se mexeu) e o comportamento deles é o mesmo — o
que mudou é **quem os renderiza**: agora é
`/orcamentos/[projetoId]/[orcId]`, com a versão em `?v=<versaoId>`. A rota
antiga sobreviveu como `permanentRedirect`, então nenhum link gravado
quebrou.

**O card "Versões do orçamento" saiu** (`versoes-list.tsx` removido). No
lugar dele, uma fita de abas com o `+` à esquerda:

- `+` → **criar do zero** / **copiar uma versão existente** (submenu com
  "N itens · R$ X · honor. Y%" de cada uma) / **importar planilha**.
- Selo **MAIS RECENTE** na mais nova (sempre a primeira à esquerda) e
  **APROVADA** na aprovada.

**Deletar versão** — no lugar do `X` "cancelar" de cada linha da lista —
virou botão no cabeçalho, à direita de Duplicar, e incide sobre a aba
selecionada. Apaga de verdade: versão, grupos, itens e os BVs deles.
Disponível para todos os papéis por enquanto; o gate por perfil fica para
a etapa de permissões (decisão do Tiago).

Trava em três casos: versão **aprovada** (o botão nem aparece — apagá-la
desfaria a aprovação em silêncio, porque a FK é SET NULL), versão que
**virou job**, e a **última** versão do orçamento (aí o botão fica visível
e desabilitado, com o motivo no tooltip). As três valem no servidor.

**A versão mais recente é sempre a aba mais à esquerda** e leva o selo
MAIS RECENTE — sem exceção, agora que versão fora do jogo é apagada em vez
de virar "cancelada".

**Moeda, Câmbio, Honorários e Impostos saíram do `VersaoEditorDrawer`** e
viraram uma linha com "Editar" à direita de Impostos, que abre os quatro
campos no lugar. Mesmas regras de antes — a server action é a mesma. O
drawer continua no repositório, sem consumidor nesta tela.

**A planilha não foi tocada.** Cores de `_planilha/blocos.ts`, calha de
BV, chave Bruto ⇄ Líquido, "Recolher todos": tudo igual. A planilha
desenhada no handoff é ilustrativa e traz a paleta invertida — não vale
contra a decisão 015.

**Pega geral, achada na conferência:** Server Action que chama
`redirect()` devolve `undefined` ao cliente. `criarVersao`,
`duplicarVersao` e `criarOrcamento` agora declaram
`Promise<ActionResult | void>` e os call sites testam `res && !res.ok`.
Antes o tipo mentia; o defeito ficava escondido porque o redirect trocava
de página. Com orçamento e versão na mesma rota, ele apareceu na hora.

**Verificação (logado, 21/08/2026):**

- `TESTE-0003/26-01` (Teste Alterações Job 1): troca de aba v1 ⇄ v2,
  edição no lugar do Câmbio (1 → 5,42 → 1, revertido), `+` → copiar v1
  criando a v3 (1 grupo, 1 item) e **delete da v3** pelo botão do
  cabeçalho. Conferido pelo MCP que grupo e item foram junto, sem órfão, e
  que a auditoria gravou `numero_versao: 3, itens_apagados: 1`. Sem `?v=`
  a tela volta para a v2.
- `ORC-0001` (PEVETE-0001/26, job criado): as 5 abas, `+` e "Editar"
  travados pelo estado protegido, v5 aprovada com os banners e o
  `FluxoAbertura` intactos, v4 substituída abrindo com 9 grupos e 44
  itens.
- Rota antiga `.../versoes/<id da v3>` redirecionando para `?v=` com a
  aba certa; `?v=` inválido caindo na aprovada, sem 404.
- Export da v5 devolvendo `orcamento-ORC-0001-v5.xlsx` (200,
  `content-type` de xlsx).
- Criação de orçamento pelo formulário caindo em `?v=<v1>` — criado o
  `TESTE-0003/26-07 Teste Abas Versoes` como dado de teste, com v1..v5
  vazias (v2 pelo "criar do zero", v3 idem, v4 e v5 por "Duplicar").
- **Trava nova de `duplicarVersao`, provada pelo bypass no console:** em
  `ORC-0001` (job criado) a action recusa com "Não é possível criar versão
  em orçamento job_criado", e num orçamento editável ela redireciona
  normalmente. Duplicar cria uma versão, então tem que obedecer à mesma
  regra de `criarVersao` — antes só `criarVersao` a aplicava, e o botão
  "Duplicar" da lista não tinha gate nenhum.
- `/orcamentos`, `/orcamentos/[projetoId]`, `/agregado`, `/multi`,
  `/jobs`, `/jobs/[jobId]` e `/financeiro` abertos sem erro; zero erro de
  console em aba nova.
- **Travas do delete, pelo bypass no console** (por fora do cliente):
  versão única → "O orçamento precisa de ao menos uma versão"; v5 aprovada
  do `ORC-0001` → "Versão aprovada não pode ser deletada"; id inexistente
  → "Versão não encontrada". Na aba aprovada o botão não é renderizado; na
  aba de versão única ele aparece desabilitado com o motivo.

---

## ⚠️ 21/08/2026 — o que o delete de versão exigiu do banco

Três migrations saíram junto com o botão, e valem como aviso para quem for
mexer em delete neste esquema:

1. **`20260821000003_remover_versoes_canceladas.sql`** — DESTRUTIVA,
   autorizada pelo Tiago. Apagou as 2 versões que estavam `cancelada`
   (`PEVETE-0002/26-01` v1 de 29/07 e a v3 criada na conferência). O valor
   `cancelada` continua no enum; nenhum caminho da UI o produz mais.
2. **`20260821000004_delete_de_versao_orcamento.sql`** —
   `versoes_orcamento` **não tinha GRANT nem policy de DELETE**. Só
   SELECT/INSERT/UPDATE, porque até então nada apagava versão. O sintoma
   foi `permission denied for table versoes_orcamento` — que é o GRANT
   faltando; a policy ausente, sozinha, teria dado 0 linhas afetadas **em
   silêncio**, que é bem pior de diagnosticar.
3. **`20260821000005_rpc_deletar_versao_orcamento.sql`** — apagar em três
   chamadas ao PostgREST são três transações. A terceira falhou (o GRANT
   acima), e a versão ficou sem itens e sem grupos, sem aviso. Virou RPC:
   uma chamada, uma transação. `SECURITY INVOKER` — o RLS de tenant
   continua valendo, não é bypass.

**A ordem item → grupo → versão é obrigatória.** `versoes_orcamento` tem
CASCADE para os dois, mas `versoes_orcamento_itens.grupo_id` referencia o
grupo com **RESTRICT**, checado na hora. Um `delete from
versoes_orcamento` seco pode bater nesse RESTRICT e falhar inteiro,
dependendo da ordem em que o Postgres processar as cascatas.
## ⚠️ 21/08/2026 — cidade do orçamento virou combobox com busca no servidor

Fecha o item 3 da seção 12.9. O formulário de orçamento
(`orcamento-form.tsx`) usava um `Select` alimentado pela lista **inteira**
de cidades ativas do tenant, e cinco páginas `force-dynamic` carregavam
essa lista sem `limit` a cada visita. Com as 2 cidades de hoje não doía;
com a carga do IBGE (~5.570 municípios) viraria peso morto em todo render.
A decisão 005 já dizia a regra — "nunca carregar tudo no cliente" — e o
`CidadeCombobox` já existia, usado só pelo modal de abertura de job.

**O que mudou**

- O `Select` de Cidade do formulário de orçamento virou `CidadeCombobox`:
  a página manda só as 30 primeiras e a digitação busca o resto no
  servidor (`ilike` + limite, com 250 ms de espera).
- `buscarCidades` e o `cidade-combobox.tsx` saíram de
  `versoes/[versaoId]/` e subiram para `app/(app)/orcamentos/`, que é o
  ancestral comum dos dois consumidores. A query em si virou
  `lib/data/cidades.ts` (`listarCidades`, `listarCidadesIniciais`,
  `LIMITE_CIDADES`) — o limite passa a existir num lugar só.
- As cinco páginas que traziam a lista inteira (`novo`, `multi`,
  `agregado`, o detalhe do orçamento e a versão) agora chamam
  `listarCidadesIniciais`.

**Onde o nome da cidade passou a viajar junto**

Sem a lista completa, ninguém consegue resolver `cidade_id → nome` no
cliente. Três pontos precisaram do nome vindo do servidor:

| Tela | De onde vem o nome |
|---|---|
| Editar orçamento (drawer) | embed `cidade:cidades(id, nome)` no próprio orçamento, via a prop `cidadeAtual` |
| Cards do editor **agregado** | embed `cidade:cidades(nome)` na lista de orçamentos do projeto |
| Cards recém-criados nos editores **multi** e **agregado** | o combobox devolve o par, e ele entra no rascunho como `cidade_nome` |

`cidade_nome` mora em `JobRascunho`, **não** em `DadosOrcamentoRascunho`:
é rótulo de tela, e o payload que sobe para a Server Action continua
mandando só `cidade_id` — o servidor resolve o nome sozinho e revalida a
cidade contra o tenant, como já fazia.

**Dívida vizinha que saiu junto**

`app/(app)/orcamentos/[projetoId]/page.tsx` fazia **duas** queries que
nada na página consumia — `cidades` e `categorias_dominio` de escopo
orçamento. São restos de quando o formulário de orçamento morava ali,
antes de `2950666`. Removidas: eram dois round-trips por visita numa
página `force-dynamic`.

**O que NÃO mudou**

- Nenhuma regra de negócio. Cidade continua obrigatória, continua
  revalidada no servidor e continua gravada igual.
- A tela de cadastro (`/cadastros/cidades`) segue listando tudo sem
  paginação — é a tela que existe para ver a lista inteira. Se a carga do
  IBGE entrar, ela é a próxima a precisar de paginação/busca.

**Verificação:** `tsc --noEmit` e `next lint` limpos. Conferência logada
no navegador **pendente** — entra na etapa final, junto com as demais
telas.

⚠️ **"Buscando…" que não acabava (2026-10-22).** Desde ~16/10 o IBGE não
atende a Vercel. Cada busca de 2+ letras esperava os 10 s do connect
timeout antes de devolver até as cidades cadastradas, e como `buscarCidades`
era server action — e server actions da mesma aba rodam em fila —, cada
letra digitada entrava atrás da anterior: na tela, "Buscando…" para
sempre (visto ao buscar "salva" com Salvador já cadastrado). O que mudou:

- O combobox filtra as `iniciais` no próprio navegador (sem acento e sem
  caixa) e mostra as cidades cadastradas **na hora**; a resposta do
  servidor **soma** a essa lista (o `ilike` do banco diferencia acento:
  "sao se" não acha "São Sebastião").
- A busca saiu da server action para `GET /api/cidades/busca`, abortada
  quando o termo muda. `buscarCidades` foi removida.
- `lib/data/ibge-municipios.ts`: limite de 4 s no `fetch` e, depois de uma
  falha, 5 min sem tentar o IBGE de novo.
- Erro na busca vira uma linha "Não foi possível procurar outras cidades"
  abaixo da lista local, em vez de travar.

~~Continua pendente: enquanto o IBGE não atender a Vercel, cidade **nova**
não aparece como sugestão.~~ ✅ Resolvido no mesmo dia, abaixo.

⚠️ **A lista do IBGE mora no repositório (2026-10-22).** A busca não chama
mais a API: lê `lib/data/municipios-ibge.json` (5.571 municípios, 184 KB,
`[codigo, nome, uf]` por linha), carregado por `import()` dinâmico só na
primeira busca de cada instância (~40 ms; as seguintes, < 1 ms). As páginas
que importam `lib/data/cidades.ts` não carregam o arquivo. Atualizar quando
o IBGE criar município: `node scripts/atualizar-municipios-ibge.mjs` e
commitar o diff. Efeitos colaterais:

- **Boa Esperança do Norte/MT** passou a aparecer: a API não traz a
  microrregião dele e a leitura antiga o descartava; o script pega a UF
  pela região imediata.
- `criarCidadeDoIBGE` grava o nome e a UF **oficiais** do código, conferidos
  na lista, em vez dos que o navegador mandava; código fora da lista é
  recusado.
- Saíram o limite de 4 s e a pausa de 5 min do IBGE: não há mais rede.

**Verificação:** logado, em `localhost:3271`, no formulário de novo
orçamento do TES-P001/26 — "sao se", "florian", "natal" mostram a cadastrada
em 60 ms e completam com o IBGE sem a cadastrada sumir; com a rota forçada
a falhar, Salvador fica e aparece o aviso.

---

## ⚠️ 2026-08-24 — A planilha virou uma tabela só (design "Grupos Unificados")

**Origem:** projeto Claude Design `69342d83`, arquivo
`Planilha Interna - Grupos Unificados.dc.html`, tela `2a Orçamento`.
Regra transversal em `docs/decisions/024-planilha-em-tabela-unica.md` e
`docs/09-identidade-visual-ui.md` ("Linha do agrupamento").

**O que mudou nesta tela.** Os cards de grupo acabaram. A planilha da
versão — e a de cada orçamento do rascunho, no `/agregado` e no `/multi` —
é **um card e uma tabela**, com um `<thead>` só. Cada agrupamento é uma
linha de 40px que carrega o próprio subtotal e a própria rentabilidade, os
itens ficam indentados abaixo, e a tabela fecha com **TOTAL DO
ORÇAMENTO** no `<tfoot>`. No rascunho esse rótulo leva o código
(`Total do orçamento · TESTE-0003/26-04`) e substitui a faixa solta que
ficava embaixo dos cards, cujas colunas nunca caíram no eixo das da
planilha.

**"Novo grupo" saiu da barra de ações** e virou a linha tracejada no pé do
corpo da tabela. Mesmo drawer, mesma Server Action — só a forma do
gatilho mudou (`variante="tracejada"` no `NovoGrupoDrawer`). Sem nenhum
grupo ainda ele volta a ser o botão sólido, dentro do estado vazio.

**Renomear e remover grupo:** o lápis foi para dentro da linha, ao lado do
nome; a lixeira para a calha, na altura da linha do grupo. O contador de
itens saiu da calha e entrou na linha. Decisão do Tiago, 24/08/2026.

**O Tab atravessa os agrupamentos.** Antes cada grupo era uma tabela e a
navegação morria no fim dele; agora a planilha é uma sequência só, e grupo
recolhido é pulado. Decisão do Tiago, 24/08/2026.

**O que o handoff pedia e não foi feito** (as duas decisões do Tiago,
antes de codar): repintar os blocos do orçamento (ORÇADO grafite,
PLANEJADO azul, RENTABILIDADE verde) — recusado, a paleta da decisão 015
vale em toda tela; e dar ao card de Totais um `colgroup` próprio —
recusado, o colgroup compartilhado é o que mantém as colunas no eixo.

**A coluna Rentab. R$ foi de 9,5% para 11,5%** em
`_planilha/grade-orcamento.tsx`. Ela é a única da planilha que carrega
sinal negativo, e `-R$ 117.500,00` a 13px pede ~122px — no piso de 1060px
os 9,5% davam 101px, e em `table-fixed` o excedente transborda por cima da
coluna vizinha. **Já era assim antes desta entrega**: o card de Totais, a
14px, transbordava ainda mais; o total novo no pé da tabela só tornou o
defeito visível em mais um lugar. O espaço saiu do `%` (5,5% → 4,5%), que
nunca passa de `-99,9%`, e o rodapé do card de Totais desceu de 14px para
13px, igualando o da planilha. Como a grade é compartilhada, a correção
vale para versão, rascunho e os dois cards de Totais de uma vez.

**Estado vazio novo no rascunho:** orçamento com planilha criada e ainda
sem nenhum agrupamento não tem tabela — e, portanto, não tem a linha
tracejada onde o "Novo grupo" passou a morar. Sem um bloco próprio ele
ficaria sem porta de entrada, já que o botão saiu da barra. Ganhou um
convite tracejado com o mesmo gatilho.

**Arquivos:** `itens-table.tsx` passou a receber `grupos` (todos), e
`grupo-card.tsx` virou `grupo-linha.tsx`, exportando só `NomeDoGrupo` e
`AcoesDoGrupo`. No rascunho, `grupo-rascunho-card.tsx` virou
`grupo-rascunho-linha.tsx` pela mesma razão.

**Verificação:** `tsc --noEmit`, `next lint` e `npm run build` limpos.
Conferido logado em 24/08/2026: versão com 3 agrupamentos (uma tabela, um
cabeçalho, colunas do Totais no mesmo eixo — medido no DOM), versão sem
grupo (estado vazio com o gatilho sólido), rascunho do `/agregado` (tfoot
com o código do orçamento), e o Tab cruzando de um grupo para o outro,
inclusive pulando um grupo recolhido no meio.

---

## ⚠️ 2026-08-25 — O Totais perdeu a tabela de agrupamentos, e a linha nova nasce pelo teclado

Regra transversal em
`docs/decisions/026-agrupamentos-saem-do-totais-e-linha-nova-por-teclado.md`.

**A tabela de agrupamentos saiu do card de Totais.** Ela listava
"Grupo 1 · Grupo 2 · … / TOTAL DOS CUSTOS" com ORÇADO, PLANEJADO e
RENTABILIDADE lado a lado. Depois da decisão 024, o subtotal de cada
agrupamento mora na própria linha do grupo, na mesma grade — "Recolher
todos" mostra exatamente aquela leitura, no lugar onde a pessoa já está.
Era o mesmo número em duas grades para manter em sincronia. **Fechamento
do orçado por tipo de custo, Resultado, "Composto por" e Resultado geral
não mudaram em nada.**

**O `TotaisCard` deixou de receber `grupos`** e, com a tabela, saíram do
arquivo `agruparPorGrupo`, o `colgroup` compartilhado (`ColunasFixas`) e
os módulos de cor de bloco. Ele continua recebendo `visao`: a
rentabilidade do "Composto por" é calculada na vista ativa da chave.

**A dica de teclado saiu de dentro do card** ("Clique em qualquer célula
para editar · Tab e as setas andam · Enter desce · Esc desfaz"). Era uma
faixa cinza colada no rodapé, abaixo do TOTAL DO ORÇAMENTO, e lia como se
fosse mais uma linha da planilha. Virou texto solto embaixo do card,
mesma fonte e mesmo tamanho. Decisão do Tiago, 25/08/2026.

⚠️ **Consequência estrutural: o card da planilha agora é desenhado pela
própria `ItensTable`.** Um componente não devolve nada fora de um card
que o chamador é que desenha. `grupos-section.tsx` e (no rascunho)
`orcamento-card.tsx` pararam de envolver a tabela com
`rounded-2xl border bg-card shadow-soft` — a `ItensTable` fundiu essas
classes no `div` que já era o `relative` da calha. No rascunho a `div`
que sobrou existe só para o card e a dica ocuparem UMA vaga do `gap-4`
da coluna. Se alguém envolver a `ItensTable` num card de novo, a dica
volta para dentro do frame.

**Enter e ↓ na última linha de um agrupamento abrem o "＋ Novo item"
dele**, em vez de cair no primeiro item do grupo seguinte — o cursor vai
para a **descrição**, não para a coluna de origem, porque é o campo sem o
qual a linha não grava. Decisão do Tiago, 25/08/2026: quebra de propósito
o "Enter desce na mesma coluna", já que o gesto é acrescentar item. **O
Tab não mudou** (continua atravessando os grupos, decisão 024).

**A linha nova em branco some sozinha** — no Esc e em qualquer clique
fora dela. "Em branco" é *nenhum campo mexido* (Tipo B, 0 · 1 · 1, sem
categoria), decisão do Tiago: quem digitou um valor sem descrição
continua vendo a linha, e sai pelo X da calha. A regra de gravação é a de
sempre: **sem descrição nada vai para o banco.**

⚠️ **Quatro armadilhas que o descarte precisou respeitar** — mexer aqui
sem elas quebra em silêncio:
- O `pointerdown` chega **antes** do `blur`, e o campo só entrega o que
  foi digitado no `blur`. Descartar na hora apaga a descrição
  recém-digitada. O teste roda num `setTimeout(…, 0)`.
- **O listener é de mount (`[]`) e lê o rascunho por ref.** Foi defeito
  de verdade, pego no navegador em 25/08/2026: com o efeito dependendo de
  `draft`, o `setDraft` do `blur` devolve um objeto NOVO, o efeito se
  reinscreve e a limpeza cancela o `setTimeout` recém-agendado — a linha
  em branco fica na tela. **Teste sintético não pega**: `dispatchEvent`
  sem troca de foco não dispara `blur`, então nada se reinscreve. Só
  aparece com clique de gente.
- O menu do Radix abre em **portal fora da tabela**: sem excluir
  `[data-radix-popper-content-wrapper]`, escolher um Tipo mata a linha.
- "＋ Novo item" de outro grupo não fica mais travado por rascunho em
  branco (o clique descarta e reabre); rascunho já mexido continua
  bloqueando.

**Verificação:** `tsc --noEmit`, `next lint` e `npm run build` limpos.
Conferido logado em 25/08/2026 no orçamento Teste B3 (TESTE-0003/26-06,
projeto Teste Alterações), medindo no DOM a cada passo: Totais com zero
`<table>` e sem "Agrupamento", números do fechamento e do Resultado
idênticos aos de antes; dica como `<p>` irmã do card, 8px abaixo dele, e
no rascunho do `/agregado` os mesmos 8px; "Recolher todos" entregando a
leitura que a tabela removida dava; Enter na última linha do Grupo 1 e ↓
na do Grupo 2 abrindo a linha nova no grupo certo com foco na descrição;
Esc, clique real fora e linha com QT digitada sobrevivendo ao clique
fora. Também: item novo digitado e salvo por clique em outra célula
(gravou, "8 itens no total"), depois removido — a planilha voltou aos 7
itens e a R$ 68.000,00. Conferidos ainda o Realizado do JOB `ceedcfb5` e
a conferência da abertura do JOB-0012, os dois sem a tabela e sem erro no
console.

## ⚠️ 24–27/08/2026 — o SAVE na tela do orçamento

**Design:** `Orcamento - Versao com Save.dc.html` (projeto Claude Design).
**Regra:** `docs/decisions/028-save-entre-jobs.md`.
**Spec:** `docs/superpowers/specs/2026-08-24-save-design.md`.

O cliente fecha o orçamento e não usa todas as linhas. Elas são faturadas
assim mesmo e o valor vira crédito para um projeto seguinte — o **save**.
Uma linha em save **sai do valor do job e continua no faturamento**; uma
linha que **consome** save faz o inverso.

### A conta

`calcularTotaisVersao` passou a rodar a MESMA função sobre **duas bases**:

```
base de faturamento  = total orçado − save consumido
base de valor do job = está em save ? 0 : total orçado
```

Sem save as duas bases são iguais e todos os números anteriores ficam bit
a bit intactos — é o que garante que nenhum job existente mudou. A função
devolve três fechamentos (`faturamento`, `job`, `bruto`), a quebra
`save` (usado / gerado / custos do job) e `orcadoParaRentabilidade`.

`scripts/conferir-save.ts` prova a conta em 8 seções — inclusive a
invariante do desenho: **a soma dos dois lados dá o mesmo número**
(R$ 129.862,06 nos dois, no exemplo da decisão).

### O que apareceu na tela da versão

| Onde | O quê |
|---|---|
| Grade | coluna **SAVE** à esquerda (13 → 14 colunas), ligada pelo menu "Exibir" |
| Linha | pop-up com duas abas: *Gerar save nesta linha* e *Consumir save de outro job* |
| Consumo | uma linha pode puxar de **vários jobs** de origem; o resto segue faturado |
| Cabeçalho | chave **"Orçamento de save"** — todo item novo nasce em save |
| Totais | o fechamento se divide em três colunas (save usado · save gerado · custos do job) — ⚠️ desde 01/09/2026 **fechadas por padrão**, atrás do botão "Save"; a linha "Saldo em save" virou **"Save gerado"** e o parágrafo das duas bases virou tópico da legenda. Ver a nota de 2026-09-01 |

A linha em save fica hachurada, com planejado zerado e travado, sem BV e
**fora da rentabilidade** — a coluna ORÇADO continua cheia, porque é ela
que está sendo faturada.

### Achados do teste ponta a ponta (27/08/2026)

O teste rodou no projeto **TESTE-0005/26 · Revisão Save**, com cinco
orçamentos. O que ele encontrou nesta frente:

1. **O espelho de `A`/`D` ressuscitava o custo que o banco zerou.**
   `planejadoBrutoDoItem` devolve o ORÇADO nos tipos que não geram PP —
   e fazia isso também na linha em save, que não tem custo nenhum. Numa
   linha tipo A de R$ 20.000 em save, a rentabilidade do grupo virava
   **negativa**. `planejadoBrutoDoItem` e `realizadoBrutoDoItem` passaram
   a receber `emSave`, e `blocosDoItem` passa a marca.
2. **A rentabilidade só estava save-aware na tela da versão.** A Planilha
   Interna do job, o card de Totais do job, a visão agregada do projeto
   (produção e financeiro) e o consolidado do editor multi-job usavam
   `orcado` como base. Todos passaram a usar `orcadoRentabilidade`, que
   agora atravessa `lib/calculos/projeto-totais.ts` e os tipos da visão
   agregada.
3. **O editor multi-job perdia o save ao reabrir.** `ItemRascunho` ganhou
   `em_save`/`save_consumido` (opcionais), o carregamento do agregado
   passou a lê-los, e `totaisDoJob` devolve `orcadoRentabilidade`.
4. **O XLSX do cliente sairia com o total errado.** O export mostrava
   `valorJob` sob o rótulo FATURAMENTO — num orçamento com save esse
   número desce, e num orçamento de save inteiro sairia **zerado**, com a
   lista de itens somando outra coisa. Passou a usar o lado `bruto`, que
   é a mesma conta sobre o orçado cheio: em orçamento sem save o arquivo é
   byte a byte o de antes.
5. **A frase dos Totais ficava sem substantivo** quando a versão só
   consumia save ("2 consomem"). Virou `frasePorQueDivergem`.
6. **O card de Totais e a planilha podiam sair do eixo.** Os dois usam o
   mesmo `colgroup`, mas o piso de largura (`min-w`) divergia com a coluna
   de Save aberta. O card passou a receber `saveVisivel` e a usar o mesmo
   piso — a regra de `docs/09-identidade-visual-ui.md` volta a valer em
   janela estreita.
7. **BV na linha em save** deixou de ser oferecido na calha (o trigger
   `bv_exige_item_com_bv` já recusava no banco).

**Verificação:** `tsc --noEmit`, `next lint` e `npm run build` limpos;
`scripts/conferir-save.ts` passando; e o fluxo inteiro conferido logado no
navegador — marcar, consumir de dois jobs, aprovar, exportar e enviar para
abertura.

---

## 27/08/2026 — Envio do job: ordem dos campos, Data Evento, "recebimento" e a leitura pela conferência

Design `Enviar Job - Ajustes de Campos.dc.html` (telas 1a, 1b, 1c). Regra
completa em [decisão 029](../decisions/029-data-do-evento-recebimento-e-visao-liquida.md).

**A planilha abre em Líquido (− BV).** `VISAO_BV_PADRAO` foi de `"bruto"`
para `"liquido"`. ⚠️ **A constante serve seis telas, não as três que o
design cita**: além da versão do orçamento, do agregado e do multi-jobs,
ela também abre a conferência da abertura, as planilhas do projeto e o
Realizado do job. Todas passaram a abrir em Líquido.

**Formulário "Enviar job para abertura"** — as três colunas ficaram sempre
cheias, sem espaçador nenhum a não ser o da última linha de datas:
Produto · Regional · GP; Categoria · Cidade · Produtor; início · fim ·
**Data Evento**; e o recebimento sozinho embaixo.

⚠️ **Cidade e Regional foram separadas** — o comentário antigo do modal
afirmava que as regionais dependiam da cidade. **Não dependem:** as opções
vêm de `regionaisDoProjeto`, que sai do **projeto**. O comentário estava
errado e foi corrigido junto.

**Data Evento é campo novo e obrigatório.** Coluna `jobs.data_evento`
**nullable** de propósito (os jobs anteriores não têm o dado); quem exige
é o Zod. ⚠️ **Ela NÃO volta para o orçamento** — `orcamentos` não tem o
campo. Nome, cidade, regional, início e fim continuam voltando. ⚠️ Não
confundir com `vw_fluxo_caixa.data_evento`, que é a data do evento
**financeiro** de uma linha do fluxo e já existia.

**"Faturamento" virou "recebimento" em TODA data.** Regra do Tiago: a
palavra fica para o valor a faturar e para o processo de emitir a nota;
data em que o dinheiro entra chama recebimento. Mudou em oito lugares —
formulário, conferência do orçamento, barra da versão, banner do job
enviado, diálogo da fila do financeiro, resumo e parcelas da abertura, e
ficha do job (tabela na decisão 029 §3). ⚠️ **A coluna continua
`data_prevista_faturamento`**, o campo do form continua `dataFaturamento`
e a chave de erro continua a mesma — renomear quebraria o financeiro, o
fluxo de caixa e a fila de abertura. Ficaram intocados "Faturamento
previsto", "Faturamento save previsto" e "Enviado para faturamento em",
que falam de valor e de processo.

**"Total gerado em save"** entra no card de fechamento e como **Save** no
pop-up, **escondido quando zerado**. Vem de `totais.save.totalSaveGerado`
— o mesmo número que o card de Totais mostra como "Saldo em save". ⚠️ **A
cor não seguiu o design**: o desenho pinta de azul `#1e4fa3`, mas o save
entrou no produto com grafite `#5f5d57` (`SAVE` em `_planilha/blocos.ts`).
Azul aqui deixaria o mesmo número em duas cores a dois cliques de
distância. As duas hipóteses foram montadas lado a lado e **o Tiago
escolheu o grafite em 27/08/2026**, depois de ver as duas telas reais —
não é dedução minha, é decisão dele.

**"Ver dados do job" abre a conferência, não o formulário.** Com o job
enviado, o botão passa a abrir o pop-up de conferência em modo leitura
(título "Dados do job", ícone de pasta, só "Fechar"). Duas correções que
isso exigiu: o **Código** vinha de `proximoCodigoJob`, que é preview do
próximo número, e passa a vir de `job.codigo`; e **Cidade · Regional**
vinha do formulário, pré-preenchido com o orçamento **de hoje**, e passa a
vir de `herdados`, que é o que o job congelou.

**O modo `somenteLeitura` de `EnviarJobModal` foi removido** na sequência,
em task própria, com a leitura pela conferência já aprovada no navegador
(27/08/2026). Eram 25 pontos no componente; **o formulário agora só sabe
editar**. `HerdadosJob` manteve `cidadeNome`/`regionalNome` porque o
resumo da conferência passou a lê-los — é de lá que sai o que o job
congelou. ⚠️ Conferido na tela nos dois caminhos: o formulário com os 17
campos, todos os inputs habilitados e o botão de remover contato de volta;
e o "Ver dados do job" do JOB-0020 com título "Dados do job" e só
"Fechar".

⚠️⚠️ **Um comentário JSX órfão apagou quatro campos, e `tsc`, `next lint`
e `npm run build` passaram limpos nos três.** Ao reordenar a grade, o
recorte do bloco da Regional levou junto as duas primeiras linhas do
comentário do espaçador antigo — o `{/*` entrou, o `*/}` ficou para trás.
JSX então engoliu tudo até o comentário seguinte: **GP Responsável,
Categoria, Cidade e Produtor Responsável sumiram da tela**, e Cidade é
campo obrigatório. Nada disso é erro de sintaxe, então nenhuma das três
verificações viu. Só o navegador pegou.

**A lição:** comentário JSX desbalanceado é invisível para o compilador.
Depois de mexer em bloco de JSX por recorte/colagem, conferir que
`{/*` e `*/}` batem em número no arquivo — e, principalmente, **abrir a
tela**. Build limpo não é prova de que a tela existe.

**Verificação:** `tsc --noEmit`, `next lint` e `npm run build` limpos, e
**conferido logado em 27/08/2026** no orçamento TESTE-0003/26-07 (projeto
Teste Alterações) e no TESTE-0005/26-04 (projeto Revisão Save): planilha
abrindo em Líquido (− BV); os 17 campos do formulário na ordem do design;
"Total gerado em save · R$ 25.000,00" batendo com o "Saldo em save" do
card de Totais; e "Ver dados do job" do JOB-0020 abrindo a conferência em
leitura, com o código certo, "Recebimento em" e "Save · R$ 60.000,00".

⚠️ O build rodou numa **cópia isolada** do repositório (scratchpad, com
`node_modules` por symlink) porque `npm run build` com dev server ligado
corrompe o `.next` e derruba o CSS do preview.

⚠️ **O `next dev` da porta 3000 é o do worktree `determined-hodgkin`, não
o do repositório principal.** Meia hora foi gasta achando isso: a tela
não mudava porque o servidor servia outro checkout. Para conferir o
`main`, subir servidor próprio (`preview_start`, que pega outra porta) —
o cookie de sessão do `localhost` vale para qualquer porta.

---

## ⚠️ Nota de 2026-09-01 — a coluna Save fora da planilha da versão

Três entregas seguidas mexeram no save e o corpo deste handoff, escrito
antes delas, ficou descrevendo o estado antigo em alguns pontos. O que
vale hoje:

### 1. A coluna Save também nas visões agregadas

Ela existia só na planilha da versão e na planilha interna do job. Agora
está nas três visões agregadas — Orçamento, Jobs e Financeiro. Em
Orçamento e Jobs com liga-desliga (o menu "Exibir" das agregadas de
jobs/financeiro; a alça colada na tabela no agregado de orçamento); no
Financeiro **sempre presente**, porque é ali que se confere o crédito
entre jobs.

No agregado de **Orçamento** a coluna é editável (o `+` abre o mesmo
formulário da versão); em Jobs e Financeiro é só leitura. Só orçamento
**já salvo** abre o formulário: as actions gravam por id do item no banco,
e orçamento novo ainda tem id local.

### 2. A divisão do fechamento nasce FECHADA, e está nas quatro telas

A divisão em save usado · save gerado · custos do job ganhou botão
(`components/fechamento-por-save.tsx`) e passou a existir nas quatro
planilhas de acompanhamento: versão do orçamento, agregada de orçamentos,
planilha interna do job e agregada de jobs/financeiro. **Nasce fechada**,
como no design — antes a versão do orçamento abria dividida.

O card de Totais **não** ganhou coluna de Save: o alinhamento sai de
Save + Item somarem a largura do Item do Totais, como já fazia a
`grade-job`.

### 3. "Saldo em save" agora é "Save gerado"

E a explicação das duas bases (por que faturamento previsto e valor do job
divergem) saiu do rodapé da coluna e virou o **segundo tópico da legenda**,
com o mesmo ícone do primeiro. Vale nas duas planilhas internas.

### 4. O save só é oferecido depois do envio para faturamento

Regra nova, do Tiago: o seletor de consumo só lista job **já enviado para
faturamento**. Isso reverte o que a decisão 028 §6 dizia — está tudo
explicado na nota de 2026-09-01 daquele documento, inclusive o ponto que
mais importa na operação: **o saldo não expira**. Uma vez oferecido, ele
segue oferecido depois da nota emitida, depois do recebimento e depois do
encerramento do job.

---

## ⚠️ Nota de 2026-09-01 — a chave "Meus / Todos" na lista de projetos

Decisão [036](../decisions/036-filtro-meus-e-produto-regional-nas-listas.md),
do design `Listas - Filtro Meus e Colunas Produto Regional`.

A barra de `/orcamentos` passa a abrir com a chave **Meus / Todos**
(`components/ui/chave-meus-todos.tsx`), primeiro item, à esquerda da
busca — a mesma posição e o mesmo componente da lista de Jobs.

**Meus é o padrão.** ⚠️ **Regra ampliada em 02/09/2026:** um projeto é
"meu" quando estou **associado a ele ou a um orçamento dentro dele**,
como designado **ou** como criador. São sete vínculos, e basta um —
projeto (`responsavel_id`, `created_by`, `projeto_responsaveis`),
orçamento (`gp_responsavel_id`, `produtor_id`, `created_by`) e versão
(`created_by`). São 12 dos 18 projetos ativos hoje.

Nasceu em 01/09 mais estreita ("responsável ou produtor de algum job",
7 de 18) e com a ressalva de que projeto sem job nunca seria "meu". **Essa
ressalva caiu**: hoje um projeto recém-criado já aparece para quem o
criou. O vínculo por job continua valendo por cima, embora medido na base
ele já seja redundante.

O `meusProjetoIds` sai das queries que a página **já fazia** (projetos,
orçamentos e jobs) mais duas leves — `projeto_responsaveis` e
`versoes_orcamento` —, ambas filtradas pelo próprio usuário
(`docs/PERFORMANCE.md`). O índice
`idx_versoes_orcamento_created_by` nasceu com essa mudança.

**O resto da barra não mudou.** O mock do design mostra ali um filtro de
"empresas" que **não** foi adicionado, e omite o de **Ano**, que
permanece — a instrução foi usar só os filtros novos e manter o resto.

---

## ⚠️ Nota de 2026-09-02 — Serviço, Equipe, Descritivo e "Marca"

Decisão [037](../decisions/037-servico-no-orcamento-equipe-no-projeto-e-marca.md),
do design `Projeto e Orcamento - Equipe e Servico`.

**Serviço saiu do formulário de projeto e entrou no de orçamento**, antes
de Categoria. Grava `orcamentos.servico_id`. Os 46 orçamentos existentes
herdaram o serviço do projeto no backfill (45 preenchidos; o de fora é do
projeto que não tinha).

Serviço e Categoria leem a mesma tabela e **não** repetem opção: `escopo`
já separava as listas — `projeto` (Always On, Ativação, Fee, Interno) e
`orcamento` (Ativação, Conteúdo, Extra, Influencer). O helper
`lib/data/servicos.ts` guarda essa explicação.

`projetos.categoria_id` **fica no banco** com o dado histórico, marcada
como legada — mas **saiu do resumo do projeto**: o Serviço virou **coluna
da tabela de orçamentos**, depois de Categoria, porque cada orçamento tem
o seu e um valor único no cabeçalho contradiria a tabela abaixo. A coluna **"Serviço" saiu da lista de projetos** e deu lugar
a **GP Responsável** (primeiro nome + contador `+N`, como as regionais):
se o serviço virou assunto do job, a lista de projetos não precisa
representá-lo. Sai da mesma consulta de `projeto_responsaveis` que
alimenta o recorte "Meus", sem ida extra ao banco.

**Categoria do orçamento** ganhou **Clearance**, **Prod. Musical** e
**Cachê Artístico**, e "Ativação" virou **"Evento"** — renomeada na linha
existente, então os 23 orçamentos e 19 jobs que já a usavam passaram a
exibir "Evento". A "Ativação" do escopo `projeto` (o Serviço) **não** foi
tocada.

**O projeto ganhou Equipe**, obrigatória, na vaga do Serviço. Criador, GPs
Responsáveis e produtores dos orçamentos entram **travados** (chip sem
"x") e são **derivados na leitura**, não copiados;
`projeto_responsaveis.papel` separa `gp` de acréscimo manual (`equipe`).
`MultiSelect` ganhou a prop `travados` para isso.

**O orçamento ganhou Descritivo** (500 caracteres, o mesmo teto de
`jobs.observacoes`). Ele pré-preenche o Descritivo do envio para abertura,
onde segue editável — job já enviado manda no que aparece.

**"Produto" virou "Marca"** em toda a interface. Os nomes técnicos
(`produto_id`, `cliente_produtos`, `jobs.produto`) **não** mudaram:
renomear coluna em uso é destrutivo e não muda nada para quem usa.

---

## ⚠️ Nota de 2026-09-03 — Planilha única do projeto: Exportar, Importar e "Exibir"

Design `Exportar e Exibir - Projeto e Visao Agregada.dc.html` (projeto
Claude Design `69342d83`, lido pelo `DesignSync`). Regra em
[decisão 041](../decisions/041-planilha-unica-do-projeto-exportar-e-importar.md);
esta nota registra o que entrou e como foi conferido. Saiu em duas
entregas no mesmo dia: a primeira (commit `229d8dc`) exportava **uma aba
por orçamento**, como o design sugeria; a segunda trocou para a
**planilha única** e trouxe a importação, depois das respostas do Tiago.

### Onde os botões ficaram

**Página do projeto** (`/orcamentos/[projetoId]`): **Importar** e
**Exportar** depois de "Editar projeto", no padrão do "Exportar" da
versão (outline, ícone pequeno, popover ancorado, fecha com clique fora
ou Esc).

**Visão agregada** (`/orcamentos/[projetoId]/agregado`): **Exibir**,
**Importar** e **Exportar** na linha de resumo, ao lado de "N
orçamentos". O `<p>` dessa linha virou `<div>` para conter os popovers.

### Exportar

`_selecao/exportar-orcamentos-menu.tsx`, compartilhado pelas duas telas
com seleções independentes. Lista os orçamentos do projeto (menos os
cancelados) com `nome - v{n}`, o chip do estágio do funil e o valor;
orçamento sem versão aparece travado. **Job aberto** marcado põe a linha
em alerta, trava o rodapé e oferece "Desmarcar job aberto". **Aprovado**
(ou enviado para abertura) pede confirmação. O valor de cada linha é o
**FATURAMENTO que a planilha imprime** — o lado bruto (decisão 028),
calculado na agregada sobre o que está gravado, porque a exportação lê o
banco e não o rascunho da tela.

Rota `GET /api/orcamentos/[projetoId]/export?orcamentos=a,b`: **uma
aba**, uma **seção por orçamento** (título azul escuro, subtotal
próprio), fechamento único. Versão que sai: aprovada, senão a mais
recente (`lib/calculos/versao-vigente.ts`, agora fonte única dessa
escolha para exportação e importação). Travas reconferidas na rota (job
aberto → 400; sem versão → 400; orçamento de outro projeto → 404).
Arquivo `orcamentos-{código do projeto}.xlsx`.

**Gerador compartilhado** `lib/exportacao/planilha-orcamento.ts`: o
desenho da planilha saiu da rota da versão única para cá; as duas rotas
o chamam — a da versão é o caso de uma seção sem título. **Fórmulas** em
tudo que é calculado (TT, subtotais de grupo e de seção, SUMIF por tipo,
TOTAL, HONORÁRIOS, IMPOSTO em gross-up, FATURAMENTO), derivadas de
`REGRAS_TIPO_CUSTO`, com resultado em cache. Seções com percentuais
diferentes viram parcelas por seção em HONORÁRIOS e IMPOSTO, e o rótulo
perde o "%". **Coluna H oculta** com `orc:|v:`, `grp:` e `it:` — na
versão única, o `orc:|v:` fica na H1. A exportação de versão única passou
a ter fórmulas e ids também (decisão do Tiago).

Detalhe do ExcelJS: fórmula cujo resultado é **zero** sai sem o valor em
cache (`result` omitido). O Excel recalcula ao abrir e o parser não lê
essas células, então não afeta nada — mas quem inspecionar o arquivo
sem recalcular vê a célula vazia.

### Importar

`_selecao/importar-orcamentos-drawer.tsx` + `importar-actions.ts`
(preview e confirmação, as duas releem o arquivo). Parser próprio em
`lib/importacao/parser-projeto.ts` — a planilha exportada tem outro
layout que a oficial da agência (`parser-oficial.ts` continua servindo a
importação da tela do orçamento e da versão). O plano de cada seção sai
de `lib/importacao/diff-projeto.ts`, puro e provado por script.

O preview lista orçamento a orçamento: o que muda (alteradas, novas,
apagadas, grupos), o orçado antes → depois, o resultado (`→ v{n}`, "sem
versão nova", "não entra" com o motivo). Orçamento aprovado entra como
"não entra" (até 06/10/2026 ele recebia a versão e tinha a aprovação
desfeita, com aviso em destaque — ver a nota (5) de 2026-10-07).
Confirmar cria as versões e mostra o que entrou; "Fechar" recarrega a
tela.

⚠️ **2026-09-04: a importação do projeto continua herdando o imposto da
vigente.** Em 03/09 ela passou a zerar a alíquota junto com o "Importar
planilha" da tela da versão (decisão 044) e foi **revertida no dia
seguinte**: aqui a importação cria versão em vários orçamentos de uma vez,
e zerar obrigaria a reescolher a alíquota um a um. Moeda, câmbio,
honorários, `save_por_padrao` e imposto seguem vindo da vigente, e o "Como
funciona" do drawer voltou a dizer "Honorários e imposto vêm da versão".
Quem nasce zerada é só a versão do "Importar planilha" da tela da versão.

`OrigemBanco` ganhou `estagio?` (o chip dos seletores); a página da
agregada passou a carregar `jobs` (leve, no `Promise.all` das versões)
para calcular o funil.

### Exibir

`_selecao/exibir-orcamentos-menu.tsx`, só na agregada: filtro de tela,
faixa "Exibindo N de M" com "Exibir todos", indicadores do topo intactos.
O código de cada orçamento passou a ser calculado uma vez sobre a lista
inteira (`codigos`), para o filtro não renumerar os novos.

### ⚠️ Ponta solta apontada ao Tiago

Orçamento que **já virou job e foi rejeitado pelo financeiro**
(`job_criado` + job `rejeitado_financeiro`) aparece no funil como
"Orçamento Aprovado" e **é exportável** com confirmação — mas **não é
importável**, porque `job_criado` não recebe versão nova (a mesma trava
do "Nova versão"). O preview diz isso na linha; a regra não foi mudada.

### Verificação (03/09/2026, servidor próprio, logado no Chrome)

| Tela | O que foi conferido |
|---|---|
| Projeto Teste `0-0001/26` (1ª entrega) | Exportar com Job 2 (job aberto) em alerta; "Desmarcar" libera; confirmação do aprovado; download; rota recusa job aberto com 400 |
| Visão agregada `0-0001/26` | Exibir desmarca Job 2 → faixa "Exibindo 1 de 2", um card, Totais com uma linha, indicadores intactos; "Exibir todos" restaura |
| Teste Alterações `TESTE-0003/26` — Exportar | 7 orçamentos listados; 2 jobs abertos em alerta; "Desmarcar jobs abertos" → 5 de 7; confirmação dos aprovados; `orcamentos-TESTE-0003-26.xlsx` baixado: 1 aba, 5 seções, H oculta com ids, HONORÁRIOS 12% direto e IMPOSTO por seção (0% e 19,53% misturados), FATURAMENTO R$ 186.053,64 = total do seletor |
| Teste Alterações — Importar | Arquivo editado por script (B2: Item B3 15.000 → 18.000 e Item B2 apagado; B1: grupo renomeado e linha nova sem id) enviado pelo drawer. Preview: Job 1 "Nada mudou"; B1 "1 nova · 1 grupo renomeado, R$ 100 → R$ 600 → v2"; B2 "1 alterada · 1 apagada, R$ 15.200 → R$ 18.000 → v2, aprovação desfeita"; B3 "já virou job — não entra"; Abas Versões "Nada mudou". "Criar 2 versões" → "2 versões criadas" |
| Banco, depois da importação | B1 v2 rascunho: "Grupo renomeado", Item B1 com planejado 100/1/1 **preservado**, linha nova 250×2×1 com planejado 0/0/0 e rastro "linha 9". B2: status `em_revisao`, `versao_aprovada_id` nulo, v1 `em_revisao`, v2 rascunho só com Item B3 a 18.000 e planejado 12.000 preservado. 2 linhas em `orcamento_importacoes` com o arquivo no bucket; auditoria `versao_orcamento.importada` ×2 e `aprovacao_cancelada` ×1 |
| Tela do orçamento B1 | v2 "mais recente" com o grupo renomeado e as duas linhas; "Exportar planilha" baixou a versão única com fórmulas e `orc:|v:` na H1 |
| Provas por script | 24 fórmulas do consolidado (2 seções, taxas diferentes) batem com a soma dos fechamentos brutos; parser lê de volta 2 seções / 7 itens; diff sem edição = nada; com edição = 2 alteradas, 1 nova, 1 apagada, 1 grupo renomeado, 1 casada por descrição, planejado 900 preservado |

`tsc --noEmit`, `next lint` e `next build` (em cópia isolada) limpos.
Único erro de console: `trancy-version`, atributo injetado por extensão
do navegador — não é do app.

### Verificação no servidor AO VIVO (03/09/2026, `www.sistemacalifa.com.br`, deploy do `32df7e5`)

Tudo repetido em produção, logado no Chrome, no mesmo projeto de teste:

| Tela | O que foi conferido |
|---|---|
| Projeto `TESTE-0003/26` — Exportar | 7 orçamentos listados com o valor de cada um; Job 2 e Job 3 (jobs abertos) em alerta e rodapé travado; "Desmarcar jobs abertos" → 5 de 7, R$ 190.559,29; confirmação dos aprovados; download de `orcamentos-TESTE-0003-26.xlsx`: 1 aba, 5 seções, ids na H oculta, fórmulas com cache, FATURAMENTO = total do seletor |
| Visão agregada — Exibir | desmarcar Job 1 → faixa "Exibindo 6 de 7", o card do Job 1 some, indicadores do topo intactos; "Exibir todos" restaura; Exportar da agregada abre com a mesma lista e a mesma trava |
| Projeto — Importar | arquivo exportado de produção e editado por script (B1: "Item B1" 100 → 120; Abas Versões, aprovado: linha nova "Fotografia" 800 × 1 × 2). Preview: Job 1 e B2 "Nada mudou"; B1 "1 alterada, R$ 600 → R$ 620 → v3"; B3 "já virou job — não entra"; Abas Versões "1 nova, R$ 47.000 → R$ 48.600 → v5, aprovação desfeita". "Criar 2 versões" → "2 versões criadas"; a lista recarregou com Abas Versões em "Orçamento" e 5 versões |
| Banco, depois | B1 v3 rascunho com "Item B1" a 120 e "Item novo do cliente" intacto. Abas Versões: orçamento `em_revisao`, sem `versao_aprovada_id`, v4 `em_revisao`, v1–v3 (eram `substituida`) de volta a `em_revisao` pela cascata do "Cancelar aprovação", v5 rascunho com os 5 itens e o planejado de cada um **preservado** (AR 1.300, B 11.000, B 2.500…) mais "Fotografia" com planejado zero e rastro "linha 30". 2 linhas em `orcamento_importacoes` com o arquivo no bucket; auditoria `importada` ×2 e `aprovacao_cancelada` ×1 |
| Tela do orçamento B1 | v3 "mais recente", Valor do Job R$ 694,40; "Exportar planilha" baixou `orcamento-TESTE-0003_26-04-v3.xlsx` com fórmulas e `orc:|v:` na H1 |

**Achado da verificação ao vivo:** em `A` e `D` o planejado da linha
casada **não** fica o da versão anterior — o trigger
`trg_planejado_espelha_orcado` (decisão 022) o iguala ao orçado novo
("Item B1", tipo A, chegou com planejado 120, e não 100). É o
comportamento certo desses tipos; "preservar o planejado" vale para
`AR`, `B`, `C`, `F` e `FI`, e foi assim que os itens do Abas Versões
saíram. Registrado na decisão 041.

⚠️ **Dado de teste que ficou:** `TESTE-0003/26-04` com v2 e v3,
`TESTE-0003/26-05` desaprovado com v2, `TESTE-0003/26-07` desaprovado
com v5. Para voltar cada um: deletar a versão nova e aprovar a anterior
pela tela. Detalhe no registro de testes local.

---

## ⚠️ Nota de 2026-09-03 — o menu "Exibir" da versão: sai Realizado, entra Rentabilidade, e os blocos ligam de verdade

Regra em [decisão 042](../decisions/042-blocos-ocultaveis-na-planilha-do-orcamento.md);
esta nota registra o que entrou e como foi conferido.

**O defeito:** o menu "Exibir colunas" da planilha da versão trazia
**Realizado** desmarcado — bloco que não existe nesta tela (ele nasce da
PP, dentro do job) — e **não** listava a **Rentabilidade**, que é o
terceiro bloco que a planilha de fato desenha. Os três eram texto, sem
liga/desliga, como no design original.

**O que passou a valer:**

| Item do menu | Comportamento |
|---|---|
| Save | liga/desliga a coluna (como antes) |
| Orçado | **liga/desliga o bloco inteiro** |
| Planejado | sempre exibido — item marcado, `title` "O Planejado é sempre exibido." |
| Rentabilidade | **liga/desliga o bloco inteiro** |
| ~~Realizado~~ | removido |

Esconder um bloco tira as 4 colunas dele (2 na Rentabilidade) do
`colgroup`, da faixa, do sub-cabeçalho, da linha de grupo, das linhas de
item, da linha nova, do `tfoot` **e da ordem do Tab**. Os 72% que os
blocos dividem são redistribuídos entre os que ficaram, para a largura
liberada não virar branco na coluna Item — a tabela de larguras por
combinação está na decisão 042 e em
`docs/09-identidade-visual-ui.md` ("Grades compartilhadas").

Estado de **tela**: não vai para o banco nem para a URL, e recarregar
traz a planilha inteira de volta. Nenhum número muda — Totais,
fechamento e rentabilidade são os mesmos com o bloco escondido.

Os menus das planilhas de **job** (`jobs/[jobId]/realizado` e a agregada
em `jobs/projeto/[projetoId]`) **não mudaram**: lá a grade é a
`grade-job`, que tem Realizado de verdade, não tem bloco de
rentabilidade, e o card de Totais divide o `colgroup` com os blocos. As
agregadas de orçamento (`/agregado`, `/multi`) também seguem intactas —
os defaults de `ColunasFixas` são "tudo visível".

### Verificação (03/09/2026, servidor próprio na 3000, logado no Chrome)

| Tela | O que foi conferido |
|---|---|
| Versão **aprovada** — Job 1 do `0-0001/26` | menu com Save · Orçado · Planejado · Rentabilidade, sem Realizado; Planejado sem reação e com a dica |
| idem, sem Orçado | faixa, cabeçalho e todas as linhas perdem as 4 colunas; Planejado e Rentabilidade crescem e o Item fica na largura de sempre; total R$ 79.000,00 · R$ 27.000,00 · 25,5% intactos |
| idem, só Planejado | 4 colunas ocupando os 72%; total R$ 79.000,00 |
| idem, sem Rentabilidade + coluna Save aberta | 12 colunas alinhadas, R$ 106.000,00 · R$ 79.000,00 |
| ida e volta | religando os dois, a planilha volta idêntica à original (R$ 106.000,00 · R$ 79.000,00 · R$ 27.000,00 · 25,5%) |
| Versão **rascunho** — `TESTE-0003/26-04` v3 | com o Orçado escondido: **Shift+Tab** a partir do "R$ Unit." do Planejado volta para **Categoria** (e não para o D/M do Orçado) — a ordem do Tab acompanha a tela |
| idem, linha nova | "Novo item" nasce com as MESMAS colunas das linhas acima, sem escorregar; descartada em branco, o grupo voltou a 2 itens e nada foi gravado |
| Banco | nenhuma escrita: só navegação e valores inalterados (`mesmoValor` não grava) |

`tsc --noEmit`, `next lint` e `next build` limpos. Único erro de
console: `trancy-version`, atributo injetado por extensão do navegador —
não é do app.

---

## ⚠️ Nota de 2026-09-03 — a célula selecionada: navegação pelo teclado e a linha nova provisória

Regra em [decisão 046](../decisions/046-navegacao-por-teclado-nas-planilhas.md);
esta nota registra o que entrou na planilha da versão (e, por tabela,
nos editores de rascunho do projeto, que usam a mesma `ItensTable`).

### O que mudou na tela

| Antes | Agora |
|---|---|
| clicar numa célula abria o campo | clicar **seleciona** (moldura vermelha); clicar de novo, duplo clique, Enter, F2 ou digitar abrem |
| Tab abria a próxima célula editável, pulando as calculadas | ← → ↑ ↓ e Tab andam a **seleção** por toda célula de item, inclusive Total e Rentabilidade |
| escolher na lista (Tipo, Categoria) pulava para a próxima célula | escolher grava e a seleção **fica na célula** |
| Enter num campo descia | continua descendo (decisão do Tiago); Tab, ↑ e ↓ confirmam e andam; Esc cancela |
| dica de teclado fora do card | continua fora, agora com as teclas novas (setas, Enter abre, digitar substitui, Home/End, Esc). O rodapé do design — endereço · valor · modo da célula — foi implementado e **retirado no mesmo dia** a pedido do Tiago: desnecessário, a moldura já diz qual célula está selecionada |
| linha nova esperava o servidor: "Novo item" e lixeiras desligados até o refresh | a linha vira **item provisório** na hora (mais clara, sem ação na calha), o cursor segue, o id real entra por baixo; recusada, volta a rascunho com o que foi digitado |

↓ ou Enter na última linha do grupo continuam abrindo o "Novo item"
dele; ↓ num rascunho em branco o descarta e segue; Esc num rascunho em
branco o descarta e devolve a seleção à última linha do grupo. Linha de
grupo, total e a coluna Save ficam fora da seleção. Esconder um bloco
pelo "Exibir" tira as colunas dele da navegação.

A máquina de seleção mora em `_planilha/selecao.tsx` e é a mesma da
planilha do job — não reimplementar por tabela.

### Verificação (03/09/2026, servidor próprio na 3000, logado no Chrome — `TESTE-0003/26-04` v3)

| O quê | Resultado |
|---|---|
| clique em "R$ 120,00" (Orçado, Item B1) | moldura vermelha na célula (na hora, o rodapé ainda existia e mostrava "Item B1 · Orçado · R$ Unit. · R$ 120,00 · Enter abre") |
| ↓ → → → | seleção anda para o Total da linha 2, calculada — selecionável, não abre |
| ← Enter | D/M abre com "1" selecionado |
| Esc, tecla `3` | a célula abre já com "3" no lugar do conteúdo |
| Esc, Tab | Tab anda a seleção para o Total sem abrir nada |
| Home → Enter (Tipo) | a lista abre (A · Direto … B · Bi-trib. marcado); ↓ e Esc fecham sem mudar, e a seleção continua no Tipo |
| ↓ na última linha | "Novo item" nasce com a descrição aberta; Esc descarta em branco |
| ↓, "Linha teste navegacao", Enter | a linha aparece **no mesmo instante**, mais clara, "3 itens", sem lixeira e sem abrir célula; ~3s depois está sólida, com lixeira e editável — o id real chegou e o refresh passou |
| lixeira → Remover | a linha de teste saiu; a versão voltou a 2 itens (dado restaurado) |

⚠️ Para o Chrome MCP: clique por coordenada ou por `ref` não chega ao
`<td>` da célula — selecione por `document.querySelector('[data-cel=…]').click()`
no `javascript_tool` e depois use as teclas de verdade.

---

## ⚠️ Nota de 2026-09-04 — a lixeira do grupo leva os itens junto

Regra em [decisão 049](../decisions/049-remover-grupo-leva-os-itens-junto.md);
esta nota registra o que mudou na planilha da versão.

### O que mudou na tela

| Antes | Agora |
|---|---|
| grupo com item dentro recusava a remoção: "O grupo X tem N itens. Remova os itens primeiro para poder excluir o grupo." | a confirmação avisa: "O grupo **X** e os N itens dentro dele saem da planilha. Essa ação não pode ser desfeita." |
| botão "Remover" (que não removia nada quando havia item) | botão **"Remover grupo e N itens"** — o número está no botão, não só no texto |
| grupo vazio: removia | igual, mesma frase e botão "Remover" |

A recusa também sumiu do servidor: `removerGrupo` não conta mais itens
para barrar, conta para **auditar**. Ela grava
`grupo_orcamento.removido` com `itens_apagados` no metadata — depois do
delete não há de onde ler quantas linhas existiam.

Continuam de pé: versão aprovada não perde grupo (a calha nem mostra a
lixeira em tela `readOnly`), e a lixeira da linha do item continua
removendo item a item.

### O que mudou no banco

RPC nova `deletar_grupo_orcamento(uuid)`
([migration `20260904100001`](../../supabase/migrations/20260904100001_rpc_deletar_grupo_orcamento.sql)),
`SECURITY INVOKER`, `execute` só para `authenticated`. Ela apaga item →
grupo **numa transação só**, pela mesma razão da RPC de deletar versão
(`20260821000005`): dois deletes pelo PostgREST são duas transações, e a
falha da segunda deixaria os itens apagados e o grupo de pé. A ordem é
explícita porque `versoes_orcamento_itens.grupo_id` é `ON DELETE
RESTRICT`; `itens_bv` e `saves_consumos` caem por CASCADE a partir do
item.

### Verificação (04/09/2026, servidor próprio na 3000, logado no Chrome — `TESTE-0003/26-07` v6)

| O quê | Resultado |
|---|---|
| grupo "Grupo teste remocao" criado com 2 itens pelos fluxos da tela | planilha em 2 grupos · 8 itens |
| lixeira do grupo | "Remover grupo? O grupo **Grupo teste remocao** e os 2 itens dentro dele saem da planilha." + botão "Remover grupo e 2 itens" |
| confirmar | grupo e os 2 itens somem; planilha volta a 1 grupo · 6 itens, total R$ 49.100,00, "Aprovar versão" habilitado de novo |
| conferência no banco | grupo apagado, **0 itens órfãos**, os 6 itens do "Grupo 1" intactos |
| `audit_events` | `grupo_orcamento.removido` · `{"nome":"Grupo teste remocao","itens_apagados":2}` |
| grupo vazio ("Grupo vazio teste") | frase antiga ("O grupo está vazio…") e botão "Remover"; removeu |
| console | só o aviso de hidratação de uma extensão do Chrome (`trancy-version`), alheio ao ERP |

O dado de teste criado para esta conferência foi removido junto: a v6
está exatamente como estava antes.

---

## ⚠️ Nota de 2026-09-04 — a planilha do cliente abate o crédito de save consumido

O Tiago conferiu a regra da planilha exportada (decisão 041) e apontou
uma metade que nunca tinha sido implementada: o save **gerado** já
entrava (nota de 27/08 na decisão 028), mas o save **consumido** de
outro job saía cheio — o cliente que recebesse as planilhas da origem e
do consumidor veria a receita cobrada duas vezes. Conferido em dinheiro
no par `TESTE-0006/26-01`/`-02`: as duas planilhas somavam
R$ 170.871,13; agora somam **R$ 129.862,06**, o compromisso da decisão
028. Regra e apresentação atualizadas na decisão 041 (seção "O que sai
no fechamento") e cruzadas na 028.

### O que mudou

- **`calcularTotaisVersao().cliente`** — quarto fechamento: base do
  `faturamento` (save gerado dentro, consumido fora) com a alavanca de
  principal do `job` (o cliente compromete também o que paga direto ao
  fornecedor). Sem save, coincide com `bruto` e `job`. O `bruto`
  continua no motor, sem uso nas telas.
- **Planilha** (`lib/exportacao/planilha-orcamento.ts`): itens seguem
  cheios; linha nova **"(−) PAGO COM CRÉDITO DE SALDO ANTERIOR"** entre
  TOTAL e IMPOSTO, só quando há consumo; HONORÁRIOS, IMPOSTO e
  FATURAMENTO passam a ser líquidos do crédito. Coluna **I oculta** com o
  consumo por item alimenta as fórmulas (`SUMIF` sobre G e I); a linha de
  crédito é `-SUM(I)`. Orçamento pago inteiramente por crédito sai com
  FATURAMENTO **R$ 0,00** e a linha explicando — aceito pelo Tiago.
- **Seletor "Exportar"** das duas telas mostra o mesmo número da planilha
  (`cliente.total`); a nota de rodapé do seletor diz que o crédito já
  está abatido.
- Parser e importação não mudam: a coluna I não é lida.

### Verificação (04/09/2026, servidor próprio na porta 57426, logado)

| Onde | O que foi conferido |
|---|---|
| Script sobre os itens reais do `Revisao 1` | bruto 147.632,41 · job 136.497,83 · faturamento 125.714,18 · **cliente 133.714,18**; sem save os três coincidem |
| Script do gerador (2 seções, taxas diferentes, 1.500 de crédito) | 25 fórmulas batem com a soma dos `cliente`; linha de crédito `-SUM($I$4:$I$15)` = −1.500; coluna I oculta; parser e diff inalterados |
| Projeto `TESTE-0006/26` — seletor | Revisao 1 **R$ 133.714,18**; Pago só por save **R$ 0,00**; Consome o Save 20.504,54; Origem do Save 109.357,52 — os mesmos números da conferência |
| Arquivo baixado (`Revisao 1`) | Item 4 com 10.000 na coluna I oculta; TOTAL 112.000; **(−) PAGO COM CRÉDITO DE SALDO ANTERIOR −10.000**; IMPOSTO 19.474,18; HONORÁRIOS 12% 12.240; FATURAMENTO **133.714,18** = seletor |
| Visão agregada — seletor | mesmos quatro valores |

`tsc --noEmit`, `next lint` e `next build` (em cópia isolada) limpos.

### Verificação no servidor AO VIVO (04/09/2026, `www.sistemacalifa.com.br`, deploy do `34b1ba3`)

| Onde | O que foi conferido |
|---|---|
| Projeto `TESTE-0006/26` — seletor | Revisao 1 **R$ 133.714,18**, Pago só por save **R$ 0,00**, Consome o Save 20.504,54, Origem do Save 109.357,52; total dos quatro R$ 263.576,24 (antes do deploy, R$ 324.070,83) |
| Arquivo baixado de produção (`Revisao 1`) | coluna I oculta com 10.000 no Item 4; TOTAL 112.000; **(−) PAGO COM CRÉDITO DE SALDO ANTERIOR −10.000**; IMPOSTO 19.474,18; HONORÁRIOS 12% 12.240; FATURAMENTO **133.714,18** — idêntico ao arquivo local |

Nada foi gravado no banco nesta rodada: só exportação.

## ⚠️ Nota de 2026-09-08 — o job devolvido volta para cá, e o envio à abertura se cancela daqui (decisão 057)

**Commit:** ver `git log` desta data.
**Migrations:** `20260908100001` e `20260908100002` — ver a nota do mesmo dia no `HANDOFF_JOBS.md`.
**Regra:** `docs/decisions/057-rejeicao-e-cancelamento-do-envio-a-abertura.md`.

A tela do orçamento passou a **ler o status do job** (`status` e
`motivo_rejeicao` entraram no select de `jobs` em `page.tsx`, e em
`JobExistente`). Até aqui ela dizia "Job enviado para abertura ·
aguardando" mesmo com o job devolvido.

### `FluxoAbertura` — a etapa `devolvida`

| Etapa | Banner (`BannersEstado`) | Barra | Botões |
|---|---|---|---|
| `aprovada` | verde, "Versão v1 aprovada" | "Próximo passo: abrir o job" | Enviar Job para Abertura |
| `enviada` | "Job enviado para abertura · JOB-NNNN" | recebimento previsto | **Cancelar envio à abertura** · Ver dados do job |
| `devolvida` (job `rejeitado_financeiro`) | **vermelho**, "Abertura devolvida pelo financeiro · JOB-NNNN", com o **motivo** e "Ver job" | "devolvido pelo financeiro · revise e reenvie" | **Cancelar envio à abertura** · Enviar Job para Abertura |

- **`?abertura=revisar`** (vindo do "Revisar abertura" da página do job)
  abre o formulário assim que a tela monta, preenchido com o que o job
  devolvido tinha — `inicialModal` já lia do job. O parâmetro sai da URL
  com `router.replace`; um `history.replaceState` solto era desfeito pelo
  router do Next na primeira server action (o parâmetro voltava).
- **Cancelar envio à abertura** confirma num `ConfirmDialog` e chama
  `cancelarEnvioParaAbertura` (`abertura-actions.ts`). Erro da action
  aparece na barra, à esquerda dos botões, depois que o diálogo fecha.
- `ConfirmarEnvioModal` ganhou `reenvio`: título "Tem certeza que quer
  reenviar…", descrição "volta à fila do financeiro… no mesmo código" e
  botão "Sim, reenviar job".

### `enviarJobParaAbertura` — o reenvio

Com um job vivo em `rejeitado_financeiro`, a action **atualiza o mesmo
job** em vez de criar outro: contatos de cobrança substituídos primeiro
(delete + insert), depois nome, produto, cidade, regional, datas, data
do evento, recebimento, descritivo, GP e produtor, `status =
aguardando_abertura` e `motivo_rejeicao = null`; nome, cidade, regional e
datas vão para o orçamento como no envio. O orçamento fica `job_criado`.
Valor, cópia da planilha, saves, BVs, PPs e realizado não são tocados.

### `cancelarEnvioParaAbertura`

Só em `aguardando_abertura` ou `rejeitado_financeiro`; bloqueia com **PP
fora de `cancelada`** (a mensagem manda cancelá-la na aba de Pedidos de
Produção); devolve `saves_consumos` (troca `job_item_orcado_id` por
`item_versao_id`) e `itens_bv` (solta `job_item_orcado_id`) à versão;
job → `cancelado`; orçamento `job_criado` → `aprovado`. Auditoria
`job.envio_abertura_cancelado`.

⚠️ **O realizado NÃO entra no bloqueio**, embora a decisão tenha nascido
dizendo "PP ou realizado". Ele não é digitado desde 21/08/2026: é
derivado das PPs pelo trigger `recalcular_realizado_do_item`. Contar os
dois seria contar a mesma PP duas vezes, e a mensagem mandava zerar uma
célula que nenhuma tela edita. Ver a nota da decisão 057.

### Pegadinha do `?abertura=revisar`

Tirar o parâmetro da URL com `history.replaceState` **não funciona**: o
router do Next ressincroniza a URL com a árvore dele na primeira server
action, e o parâmetro volta — o formulário reabria sozinho depois do
envio. É `router.replace` que resolve, e ele não derruba o modal (o
estado é do `FluxoAbertura`).

A verificação no navegador está na nota do `HANDOFF_JOBS.md` de hoje —
duas rodadas, incluindo a devolução de save e de BV à versão, o bloqueio
por PP e o gate do job já aberto.

---

## ⚠️ Nota de 2026-09-08 — o orçamento nasce um a um, e o editor multi-jobs sai (decisão 060)

**Commit:** ver `git log` desta data.
**Migrations:** nenhuma.
**Regra:** `docs/decisions/060-orcamento-nasce-um-a-um-e-o-editor-multi-jobs-sai.md`.

Pedido do Tiago: o orçamento do projeto deixa de ser uma forma de criar
orçamentos e passa a ser só o conjunto dos que já existem — a visão
agregada, o Exportar e o Importar da 041.

### O que mudou na lista do projeto (`[projetoId]/page.tsx`)

- **"+ Novo orçamento" vai direto ao formulário** de
  `/orcamentos/[projetoId]/novo`. É um `<Link prefetch={false}>` com a
  mesma classe vermelha que o botão do menu tinha; sem `ChevronDown`,
  sem pop-up.
- `novo-orcamento-menu.tsx` **foi apagado**. Era o menu feito à mão sem
  Radix (§15.1); não sobrou quem o usasse.

### O que saiu

- `[projetoId]/multi/page.tsx` e `multi/editor-multi-jobs.tsx`
  **apagados**. A URL `/multi` cai em 404. O Tiago escolheu apagar em vez
  de deixar a tela viva sem link.
- `[projetoId]/multi/actions.ts` **virou `_rascunho/salvar-em-lote.ts`**,
  sem alteração no conteúdo além do import relativo de `./tipos`. A
  visão agregada continua importando `salvarOrcamentosDoProjeto` dela
  (`agregado/actions.ts`) para gravar os orçamentos criados na tela.

### O que NÃO mudou

- **A visão agregada continua criando orçamento** pelo "Novo orçamento
  de job" (modal com o `OrcamentoForm`, código gerado no salvar). O Tiago
  decidiu manter.
- `_rascunho/` inteiro (card, linha de grupo, modais, parse) segue igual:
  agora serve só à agregada.
- Exportar e Importar do projeto e da agregada (041) não foram tocados.

### Onde `/multi` ainda aparece neste arquivo

As seções 15, 21 e as verificações de 21/08, 24/08 e 03/09 citam o
`/multi` como tela existente. São registro do que foi feito na época e
ficam como estão; a partir desta nota a rota não existe.

### Verificação (08/09/2026, servidor próprio na 3000, logado no Chrome)

Projeto "Projeto Teste" (`0-0001/26`, quatro orçamentos):

- `/orcamentos/[projetoId]`: o cabeçalho da lista mostra "Visão agregada"
  e o botão vermelho "Novo orçamento" **sem a seta e sem pop-up**; o
  `href` é `/orcamentos/[projetoId]/novo`. O clique abre o formulário
  "Novo orçamento" com o projeto pré-preenchido e o código previsto
  `0-0001/26-NN`.
- `/orcamentos/[projetoId]/multi`: **404** ("Página não encontrada").
- `/orcamentos/[projetoId]/agregado`: abre inteira — KPIs, os quatro
  orçamentos e o botão "Criar orçamento de job" no lugar de sempre. O
  import de `salvarOrcamentosDoProjeto` pelo caminho novo compila e a
  tela monta.
- Zero erro de console nas três telas, em aba nova. `tsc`, `next lint` e
  `npm run build` limpos.

---

## ⚠️ O planejado de `A` e `D` destrava, e o BV sai da conta do orçamento (2026-09-08)

Decisão [062](../decisions/062-bv-so-no-realizado-multiplo-e-com-aliquota-propria.md).
Do lado do ORÇAMENTO, três coisas mudaram na planilha da versão e no
editor agregado do rascunho.

### 1. `A · Direto` e `D · Interno` voltam a ter planejado digitado

As três células do bloco PLANEJADO **abrem para edição** nesses dois
tipos, como já abriam em `AR`, `B`, `C`, `F` e `FI`. O Tab não pula mais
por cima delas, e a Server Action deixou de recusar a escrita.

Some com isso a frase que estas seções repetiam desde 21/08/2026 — *"em
custo A e D o planejado espelha o orçado e não é digitado"*. **Não é mais
verdade.** O único caso que ainda trava o planejado é a **linha em save**,
que tem custo zero neste projeto ([028 §9](../decisions/028-save-entre-jobs.md)).

Nenhum número existente mudou: os 34 itens `A` das versões estavam com
`planejado = orçado`, e continuam — o que mudou é que agora dá para
editar.

### 2. O BV não mexe em nada nesta tela

O BV passou a descontar **só o REALIZADO**, que só existe depois que o
job abre. Consequências aqui:

- **A chave Bruto ⇄ Líquido saiu** da planilha da versão e do editor
  agregado. Ela não mudaria número nenhum. A vista dessas telas ficou
  fixa em "bruto" — deixá-la em "líquido" manteria a coluna rotulada
  "Total líquido" sem deduzir nada. Nas telas do job a chave continua.
- **A linha `+ BVs (planejados, líquidos)` saiu do card de Totais** e do
  resumo do cabeçalho. O Resultado operacional planejado passou a ser
  `Valor do Job − Impostos − Custo planejado`, sem BV.
- **A aprovação da versão não congela mais** `bv_liquido_planejado`. A
  coluna continua no banco com o que já foi congelado; ninguém a lê.

### 3. O BV continua sendo lançável aqui, e agora são vários

O "+ Adicionar BV" da calha **fica** (decisão do Tiago): ele registra a
comissão já combinada e viaja para o job na abertura. O que mudou é o
formulário — ele virou **lista**, um item aceita **vários BVs**, e cada um
tem fornecedor, prazo, situação e **alíquota próprios**. A alíquota é
campo digitado, pode ficar vazia aqui e só é exigida no Confirmar, que
acontece na planilha do job.

Detalhe de banco: caíram `uniq_bv_item` e `uniq_bv_por_copia`.

---

## ⚠️ Nota de 2026-09-08 — o import passou a ler o layout real da planilha (decisão 063)

Regra completa na
[decisão 063](../decisions/063-import-le-o-agrupamento-pela-coluna-a.md).
Pedido do Tiago com o arquivo `Modelo Planilha interna.xlsx` como **modelo
do formato** — não é conteúdo para importar.

### O que mudou em `lib/importacao/parser-oficial.ts`

| | Antes | Agora |
|---|---|---|
| Aba | "Oficial" | **"Padrão"** ou "Oficial" (sem acento/caixa), senão a primeira |
| Grupo | col A da linha de grupo | **col A de cada item** |
| Item | col C | **col B** |
| R$ · QT · D/M | D · E · F | **C · D · E** |
| Tipo | col H | **col G** |
| Planejado | I · J · K | **H · I · J** |
| Honorários | texto "12%" | número da col E da linha HONORÁRIOS (0,12 → 12) |

Vale para as **três** telas que chamam `parseOficial`: criação de
orçamento, criação em lote e importação dentro de uma versão.

⚠️ **A exportação do sistema já usava esse layout.**
`lib/exportacao/planilha-orcamento.ts` escreve A · grupo, B · item,
C · R$, D · QT, E · D/M, F · TT, G · tipo desde sempre — quem estava fora
de sincronia era o import, e planilha exportada daqui não voltava. O
parser agora aceita os dois jeitos de marcar o grupo (nome só na A, que é
o da exportação; nome só na B com o grupo repetido na A de cada item, que
é o do modelo), então o round-trip fecha. Testado: exportar e reimportar
devolve os mesmos grupos, itens, tipos e valores, com zero avisos.

⚠️ **QT e D/M zerados viram 1, com aviso.** `versoes_orcamento_itens` tem
`itens_quantidade_positiva` e `itens_dias_meses_positivo` (`> 0`), e o
modelo traz D/M = 0 em três linhas. Sem a coerção, o insert inteiro
morre. **Efeito colateral:** o total dessas linhas deixa de ser R$ 0,00 —
o subtotal de ESTRUTURA no modelo sai R$ 400,00 em vez de R$ 100,00.

⚠️ **Item sem R$ entra com R$ 0,00** (decisão do Tiago). Importar não
barra; **aprovar barra**. `bloqueioAprovacaoVersao` já recusava versão
com qualquer item de orçado zerado, na tela e no servidor, e isso não
mudou — foi só confirmado ao vivo. ⚠️ *Desde 01/10/2026 aprovar não barra
mais* — ver a nota dessa data no fim do arquivo.

### Textos de tela atualizados junto

O drawer (`versoes/importar-drawer.tsx`) dizia aba "Oficial", "coluna C
com o nome do item" e "só A/B/C/D suportados". O último era **falso**
desde que `TIPOS_CUSTO` cresceu: o código aceita **A, AR, B, C, D, F, FI**.
As duas mensagens de "Nenhum item encontrado" também passaram a dizer
onde olhar (coluna A, B e G).

### Verificação no navegador (dev server, sessão real)

Projeto **TESTE-0003/26 · "Teste Alterações"**, v2 do TESTE-0003/26-08,
que estava vazia:

| Passo | Resultado |
|---|---|
| Preview do modelo | aba "Padrão" · **4 grupos** (ESTRUTURA 14, A&B 2, SERVIÇOS 7, **CONTEÚDO** 3) · **26 itens** · orçado R$ 400,00 · planejado R$ 90,00 · honorários 12% · **3 ajustes** (D/M zerado nas linhas 6, 7 e 8) |
| Confirmação | "Esta versão está vazia — nada será apagado" |
| Depois de importar | 4 grupos / 26 itens na planilha; TIPO com A/B/C/D da coluna G; CATEGORIA vazia em todos |
| Banco | 22 itens com orçado zerado; nenhum item com QT ou D/M abaixo de 1 |
| Aprovar versão | **desabilitado**, com *"22 itens com R$ unitário orçado zerado. Preencha o orçado de todos os itens antes de aprovar a versão."* |
| Console | limpo (o único erro é a extensão Trancy do navegador, não o app) |

⚠️ **Dado de teste deixado no banco**, sob a autorização permanente de
17/08: a v2 do TESTE-0003/26-08 ficou com os 26 itens do modelo. É
rascunho, no projeto sandbox, e serve de caso pronto para a próxima
mexida no import.

⚠️ **Não exercitado**: a recusa do servidor na aprovação. A trava existe
nas duas camadas pela mesma função (`bloqueioAprovacaoVersao`, usada pelo
botão e por `aprovarVersao`), e o botão foi verificado desabilitado —
mas a chamada direta à action, por fora da tela, não foi feita.

`npx tsc --noEmit` e `next lint` limpos. **`npm run build` não rodou**:
havia dev server vivo na 3000 rodando do diretório principal, e o build
corromperia o `.next` dele.

## ⚠️ Nota de 2026-09-09 — o cadastro de fornecedor mudou de forma e de régua

O formulário de fornecedor (o mesmo nas três telas: cadastro, edição e o
"+" de dentro da PP) foi refeito sobre o desenho `Fornecedores - Novo
Cadastro`. Ver [065](../decisions/065-o-cadastro-de-fornecedor-exige-contato-e-solta-o-endereco.md).

O que muda para quem cadastra:

| | Antes | Agora |
|---|---|---|
| Endereço | seis campos obrigatórios | **opcional**, recolhido atrás de "Informar endereço" |
| CPF/CNPJ, e-mail, telefone | obrigatórios só no "+" da PP | **obrigatórios nos dois caminhos** |
| Botão de salvar | sempre ativo, erros depois do clique | **apagado até faltar nada**, com o rodapé listando o que falta |
| Banco e PIX | duas seções empilhadas | **abas**, com selo `preenchido` |

Duas armadilhas para quem for mexer:

- **As duas abas de pagamento ficam montadas** (escondidas por `hidden`),
  e o endereço recolhido também. Desmontar apagaria o que já foi digitado
  — e, no endereço, o `FormData` deixaria de mandar o que estava lá.
- **O rodapé relê o formulário inteiro por `FormData` a cada tecla.** Os
  campos seguem não controlados porque é o que o `MaskedInput` e o
  preenchimento por CEP exigem; controlar campo a campo duplicaria estado
  sem ganho.

Editar fornecedor antigo sem e-mail ou telefone passa a pedir o campo que
falta — são 2 registros na base de hoje.

## ⚠️ Nota de 2026-09-09 — o BV do orçamento herdou o campo de fornecedor novo

Decisão [067](../decisions/067-o-campo-de-fornecedor-busca-limpa-e-edita.md).
O `_bv/bv-dialog.tsx` é compartilhado pelo orçamento e pelo realizado do
job, e o campo de fornecedor dele agora **busca por nome ou documento**,
tem **✕ para zerar** e um botão ao lado que é **"+"** com o campo vazio e
**lápis** com alguém escolhido — o mesmo campo da PP.

Consequência para esta tela: a consulta de fornecedores de
`orcamentos/[projetoId]/[orcId]/page.tsx` passou a trazer `cpf_cnpj` além
de `id, nome`, porque é o documento que aparece na segunda linha de cada
opção e desempata homônimo. `FornecedorOpcao` ganhou o campo, opcional.

O recém-cadastrado entra na lista **localmente** (`fornecedorNovo`) até a
tela recarregar: `router.refresh()` no meio do preenchimento re-renderiza
a página e zerava o formulário — a mesma pegadinha vista na PP em 04/09.

## ⚠️ Nota de 2026-09-11 — a categoria "Internacional" tem planilha e fechamento próprios (decisão 072)

Decisão [072](../decisions/072-orcamento-internacional.md). Orçamento cuja
categoria tem `modelo_planilha = 'internacional'` abre a **mesma tela**,
num modo diferente. Não há rota nova.

### O que muda na tela

- **Uma coluna a mais no bloco ORÇADO**, entre D/M e Total: o total da
  linha na moeda estrangeira, calculada (total BRL ÷ taxa de compra), com
  cadeado no cabeçalho. Aparece também no subtotal do grupo e no total do
  orçamento. A faixa ORÇADO passa a 5 colunas e o piso da tabela sobe para
  1280px — **as duas coisas por flag**, então quem não pede a coluna
  (planilha nacional, card agregado do projeto) não vê diferença.
- **O cabeçalho da versão** troca "Moeda · Câmbio · Honorários · Impostos"
  por "Moeda · Compra · Fee · Int. taxes · Impostos BR" (+ "Transação"
  quando há custo). Cotação, data e venda vivem no `title` da Compra e no
  formulário — são registro de conferência.
- **O card de Totais** ganha o bloco "Cadeia internacional · faturamento",
  em duas colunas (moeda | BRL), onde cada linha soma na seguinte até o
  invoice. O rodapé nacional (Honorários → Impostos → Faturamento previsto
  → Valor do Job) sai, porque a cadeia mostra as mesmas parcelas e mais
  duas. No "Resultado", entram `− Int. taxes` e `− Int. transaction costs`.
- **Os botões acima da planilha não mudam.** "Recolher todos", "Orçamento
  de save", "Exibir" e "Importar planilha" seguem iguais.
- **A faixa continua "RENTABILIDADE"**, por extenso, nas duas telas.

### O que NÃO muda

`moeda` da versão continua **BRL** — os valores são digitados em reais, e é
esse campo que vai para `formatCurrency` na planilha inteira. `taxa_cambio`
continua 1. Quem converte é `cambio_compra`, campo próprio.

### Onde mexer

| Arquivo | O quê |
|---|---|
| `_planilha/modelo-planilha.ts` | traduz categoria → config da planilha. **Modelo novo entra aqui** |
| `_planilha/moeda-estrangeira.ts` | a conversão e as duas formatações (planilha sem prefixo, cadeia com) |
| `_planilha/grade-orcamento.tsx` | `moedaEstrangeira` no `ColunasVisiveis`, larguras, `colunasDoOrcado()` |
| `lib/calculos/versao-totais.ts` | 4º parâmetro de `calcularTotaisVersao`; `deducoesDoResultado` |
| `versoes/[versaoId]/totais-card.tsx` | `CadeiaInternacional` |
| `meta-versao.tsx` | os campos de câmbio e parâmetros |

### Armadilhas que já morderam

- **`ColunasFixas` é compartilhada** com `_totais/totais-projeto-card.tsx`,
  que a chama sem argumentos e tem `colSpan` literais próprios. Mexer no
  `(orcado ? 4 : 0)` em vez de usar a flag desalinha aquela tela junto.
- **A prop `moedaEstrangeira` é obrigatória e anulável**, nunca opcional:
  é o que obriga cada renderizador de `ItensTable` a se declarar. Opcional
  desliga a checagem exatamente na fronteira onde o campo some calado.
- **`LinhaDraft` precisa da mesma célula** das linhas de item, senão a
  linha nova escorrega uma casa.
- O trigger que trava a categoria **não pode** ser `security definer` — lá
  dentro `current_user` vira o dono da função e a trava não dispara.

## ⚠️ Nota de 2026-09-11 — o job internacional nasce pela cadeia do orçamento (decisão 072)

Segunda entrega da [072](../decisions/072-orcamento-internacional.md). O
envio para abertura passou a calcular pela cadeia do **orçamento**, e não
mais pela nacional.

### Por que isto é mais grave que uma tela errada

`abertura-actions.ts` **grava**: `valor_total`, `faturamento_previsto`,
`faturamento_save_previsto` e os dois `_abertura`. Os `_abertura` são
congelados no envio e nunca mais mudam — são a base de comparação do card
de Erratas. Um job internacional aberto antes desta correção teria ficado
com R$ 423.016,79 no lugar de R$ 515.999,99, para sempre. Não havia
nenhum: a categoria nasceu no mesmo dia.

### A regra, e a trava

Quem decide a cadeia é a categoria do **orçamento**. A do job — que o
financeiro escolhe na abertura e que vai para `jobs.categoria_id` —
classifica, não recalcula. Fosse ela, trocá-la moveria o fechamento vivo
por baixo do valor congelado e a tela do financeiro acusaria uma errata
de ~R$ 93 mil que ninguém fez.

`conferirCategoriaDoJob` (`financeiro/abertura-de-job/actions.ts`) recusa
categoria de modelo diferente nos **dois** pontos que gravam (`abrirJobNoFinanceiro`
e `editarRegistroDaAbertura`) — ele substituiu dois blocos de validação
que eram cópia um do outro. A tela filtra o Select antes
(`abertura-de-job/[jobId]/page.tsx` + `modelo_planilha_orcamento` em
`dados.ts`), mas a regra não depende dela.

### O que AINDA lê pela cadeia nacional

⚠️ **As telas do job.** `/jobs/[jobId]` mostra R$ 423.016,79 para o
JOB-0008, cujo banco tem R$ 515.999,99 — `carregar-detalhe.ts`,
`job-totais-card.tsx`, `job-realizado-section.tsx` e as duas de errata
ainda não passam o 4º parâmetro. É a próxima entrega; o dado gravado já
está certo.

## ⚠️ Nota de 2026-09-11 — a visão agregada soma cadeias diferentes (decisão 072)

Quarta entrega da [072](../decisions/072-orcamento-internacional.md). Um
projeto pode ter orçamento nacional e internacional lado a lado.

**A regra já estava na tela:** o consolidado nunca foi uma conta do
projeto — é o somatório dos fechamentos de cada orçamento, e o card já
avisava que os percentuais são a média das taxas. Cadeia diferente é a
mesma família de problema que taxa diferente.

### Onde mexer

| Arquivo | O quê |
|---|---|
| `_rascunho/tipos.ts` | `ParametrosVersao` ganhou os 4 campos da versão; `OrcamentoRascunho` ganhou `modeloPlanilha` |
| `_rascunho/rascunho.ts` | `totaisDoJob` recebe o modelo (3º argumento, obrigatório) e devolve `intTaxes`/`intTransactionCosts` |
| `_rascunho/parametros-modal.tsx` | passou a preservar por **spread** os campos que não edita |
| `agregado/page.tsx` | carrega os 4 campos da versão e o `modelo_planilha` da categoria |
| `agregado/editor-agregado.tsx` | soma as deduções; orçamento novo herda o modelo da categoria escolhida |
| `_totais/totais-projeto-card.tsx` · `jobs/projeto/projeto-totais-card.tsx` | as linhas Int. taxes / Int. transaction costs |
| `jobs/projeto/carregar-planilhas.ts` · `tipos.ts` · `page.tsx` | o mesmo do lado dos jobs |

### Por que `modeloPlanilha` fica FORA de `parametros`

Os campos de `parametros` são colunas da **versão**, e o usuário os edita
no modal de parâmetros. O modelo é da **categoria**, e ele não mexe nele.
Misturar os dois faria o modal oferecer (ou zerar) algo que não é dele —
foi por isso que o `onSalvar` do modal passou a usar spread.

### Uma diferença que NÃO é bug

A lista de orçamentos do projeto e a visão agregada podem mostrar totais
diferentes para o mesmo projeto: a **lista** usa a versão *aprovada* quando
existe, e a **agregada** usa a *vigente*. Orçamento com versão nova ainda
não aprovada aparece com números diferentes nas duas — e está certo.

## ⚠️ Nota de 2026-09-12 — exportar nacional com internacional é recusado (decisão 072)

Quinta entrega da [072](../decisions/072-orcamento-internacional.md),
primeira parte. Decisão do Tiago: **não se exporta orçamento nacional e
internacional na mesma planilha.** O nacional continua exatamente como era.

| Arquivo | O quê |
|---|---|
| `_selecao/exportar-orcamentos-menu.tsx` | `OrcamentoExportavel.modeloPlanilha` (obrigatório); aviso + Exportar travado + "Manter só os nacionais / internacionais" |
| `[projetoId]/page.tsx` | `modeloPorOrcamento` subiu de escopo e alimenta também os exportáveis |
| `agregado/page.tsx` | passa `orc.modeloPlanilha` aos exportáveis |
| `api/orcamentos/[projetoId]/export/route.ts` | embed `categorias_dominio!categoria_id(modelo_planilha)` e recusa 400 com mais de um modelo |

A regra é **"mais de um modelo no conjunto"**, não "tem internacional" —
modelo novo entra nela sem mexer aqui.

## ⚠️ Nota de 2026-09-14 — a planilha exportada do internacional é a do modelo (decisão 072)

O orçamento internacional exporta no layout da planilha que a California
já usa: SHEET · ITEM · TT USD · BRL · QT · D/M · TT BRL, fechamento FEE /
INT TAXES / TOTAL RECEBIDO EXTERIOR / INT TRANSACTION COSTS / BRAZILIAN
TAXES / INVOICING e câmbio no rodapé. Sem coluna TIPO nem SUB-TOTAL por
tipo; crédito só quando houver. Detalhes e as decisões na
[072](../decisions/072-orcamento-internacional.md).

| Arquivo | O quê |
|---|---|
| `lib/exportacao/planilha-orcamento-internacional.ts` | **novo** — `adicionarAbaOrcamentoInternacional`, `cambioDaVersao`, `cambioComum` |
| `lib/exportacao/planilha-orcamento.ts` | **intocado** — a nacional é a de sempre |
| `api/.../versoes/[versaoId]/export/route.ts` | escolhe a aba por `configDaPlanilha` (categoria do orçamento) |
| `api/orcamentos/[projetoId]/export/route.ts` | idem, e recusa 400 internacionais com moeda/compra diferentes |
| `_planilha/moeda-estrangeira.ts` | `chaveDoCambio` — a mesma chave no seletor e na rota |
| `_selecao/exportar-orcamentos-menu.tsx` · `[projetoId]/page.tsx` · `agregado/page.tsx` | `OrcamentoExportavel.chaveCambio` (obrigatório) e o aviso da trava |
| `lib/importacao/parser-oficial.ts` · `parser-projeto.ts` | recusam o arquivo com cabeçalho "TT BRL" |

### Armadilhas

- **Não mexa na nacional para caber a internacional.** São duas funções
  com a mesma assinatura; a rota escolhe. O `scripts/conferir-save.ts`
  continua sendo a prova de que a nacional não mudou.
- **FEE/INT TAXES/BRAZILIAN TAXES nem sempre são fórmula.** Sem a coluna
  TIPO, a fórmula do modelo (`TOTAL × %`) só é verdadeira quando todo item
  entra em fee e impostos. Fora disso o arquivo grava o valor do ERP — não
  "conserte" isso trocando por fórmula.
- **O ExcelJS não grava cache de fórmula que dá zero** (a própria planilha
  modelo tem isso em F9). Quem lê o arquivo sem recalcular vê vazio, não 0.
- **A importação da internacional entrou em 14/09/2026** (nota abaixo): a
  recusa desta nota foi trocada pela leitura das colunas certas.

## ⚠️ Nota de 2026-09-14 — a planilha internacional importa, e aprovar exige câmbio (decisão 072)

As três portas de importação leem a planilha internacional (versão, projeto
e visão agregada), e a planilha de um modelo é recusada em orçamento do
outro. Regras e conferência na
[072](../decisions/072-orcamento-internacional.md).

| Arquivo | O quê |
|---|---|
| `lib/importacao/parser-oficial.ts` | `lerLinhaInternacional`; `ParseResultado.modelo`; `recusaPorModelo` |
| `lib/importacao/parser-projeto.ts` | colunas D/E/F no internacional; `ItemLido.tipo_custo` pode ser `null`; `LeituraProjeto.modelo` |
| `lib/importacao/diff-projeto.ts` | tipo `null` → o da linha casada, ou B na nova |
| `versoes/importar-actions.ts` | recusa por modelo nas três ações; versão nova internacional nasce com USD e int. taxes |
| `_selecao/importar-actions.ts` | recusa por modelo por seção; a v+1 herda os sete campos internacionais |
| `_rascunho/actions.ts` · `importar-planilha-modal.tsx` · `editor-agregado.tsx` | o modal manda o modelo esperado |
| `versoes/importar-drawer.tsx` · `abas-versoes.tsx` · `[orcId]/page.tsx` | `modeloPlanilha` obrigatório no drawer e instruções por modelo |
| `lib/validations/versoes.ts` · `versoes/actions.ts` · `fluxo-abertura.tsx` | `cambioInternacional` obrigatório em `bloqueioAprovacaoVersao` |

### Armadilhas

- **`tipo_custo` `null` só existe entre o parser do projeto e o diff.**
  Quem grava lê `ItemPlanejado.tipo_custo`, que o diff sempre resolve.
- **A H da planilha é ambígua**: planejado na planilha interna, id oculto
  na exportação. O parser internacional só lê planejado quando a H não é
  `orc:`/`v:`/`grp:`/`it:`. O nacional ainda lê a I da exportação (crédito
  consumido) como quantidade planejada — defeito antigo, não corrigido
  aqui.
- **Campo novo da versão tem que entrar na v+1 da importação do projeto.**
  Foi assim que as int. taxes sumiam: a lista de campos copiados é à mão.

## ⚠️ Nota de 2026-09-14 — o "Importar planilha" da versão pergunta de onde vem o planejado (decisão 076)

[076](../decisions/076-a-importacao-da-versao-pergunta-de-onde-vem-o-planejado.md).
Nova versão e sobrescrever perguntam: **manter o planejado da versão
anterior** (vigente, ou a própria no sobrescrever) nas linhas casadas, ou
**usar o da planilha**. Nada vem marcado: quem importa escolhe (até
05/10/2026 a tela vinha marcada pelo arquivo — ver a nota daquele dia). O
casamento é o da importação do projeto: id oculto, e sem id grupo +
descrição.

| Arquivo | O quê |
|---|---|
| `lib/importacao/planejado-anterior.ts` | **novo** — `casarComAnterior`, `linhasParaGravar` |
| `lib/importacao/parser-oficial.ts` | `item_id`, `grupo_id`, `tem_planejado`; H com id não é planejado |
| `versoes/importar-actions.ts` | `versaoAnterior`; preview com o casamento; as escritas leem `origem_planejado` |
| `versoes/importar-drawer.tsx` | a pergunta e os totais conforme a escolha |

### Armadilhas

- **Case antes de gravar.** Na versão nova, a vigente é lida antes do
  insert (depois, a mais recente seria a própria); no sobrescrever, antes
  do delete.
- **A visão agregada não pergunta**: o botão dela só existe em card sem
  planilha, então nunca há planejado anterior. Não é esquecimento.
- **O preview e a escrita casam cada um por si** — a escrita reparseia o
  arquivo e relê a versão, como o resto da importação. Se a versão mudar
  entre os dois, vale o que está no banco na hora de gravar.

## ⚠️ Nota de 2026-09-14 — Fee e Always On: orçamento por trimestre, dividido em meses (decisão 078)

Categoria com `modelo_planilha = 'mensal'` (Fee e Always On, exclusivas dos
serviços de mesmo nome) abre a planilha em meses. Regras, modelo de dados e
o que fica para as entregas 2 e 3 na
[078](../decisions/078-orcamento-mensal-fee-e-always-on.md).

| Arquivo | O quê |
|---|---|
| `lib/calculos/meses-trimestre.ts` (+ teste) | trimestre, meses do período, período que acompanha os meses, rótulos |
| `lib/categorias-do-servico.ts` | quais categorias um serviço aceita — formulário e servidor usam a mesma função |
| `lib/data/meses-versao.ts` | cria os meses do período e copia meses entre versões |
| `[projetoId]/actions.ts` | par serviço × categoria, período do mensal, v1 com meses e sem grupo, troca de modelo com confirmação, troca de trimestre |
| `[projetoId]/orcamento-form.tsx` | categoria travada pelo serviço, período obrigatório no mensal, confirmação "tem certeza" da troca de planilha |
| `versoes/meses-actions.ts` | adicionar, apagar e copiar mês (RPCs) |
| `versoes/actions.ts` | nova versão com meses, duplicar copia meses, grupo nasce no mês |
| `[orcId]/planilha-mensal.tsx` | régua, mês com Totais do mês, trimestre empilhado com Totais do trimestre |
| `versoes/[versaoId]/regua-meses.tsx` · `copiar-itens-mes.tsx` · `trimestre-empilhado.tsx` | os três pedaços client da tela |
| `agregado/page.tsx` · `agregado/actions.ts` | mensal só consulta; grupo com o mês no nome; sem Fee/Always On para criar |
| `abertura-actions.ts` · rotas de export · `importar-actions.ts` (versão e projeto) · `acoes-versao.tsx` | recusas do mensal até as próximas entregas |

### Armadilhas

- **O mês mora no GRUPO.** Item não tem mês; quem precisa do mês de um item
  passa pelo `grupo_id`. Grupo sem `mes_id` numa versão mensal fica fora de
  todas as abas da régua — por isso `criarGrupo` exige o mês nesse modelo.
- **Nome de grupo é único por mês, não por versão**, no modelo mensal
  (`uniq_grupo_nome_por_mes`). O índice por versão virou parcial e manteve
  o nome.
- **A calha de ações fica fora do frame da tabela.** Na vista do
  trimestre a planilha de cada mês vai ABAIXO do cabeçalho do mês, nunca
  dentro de um card com `overflow-hidden`, ou BV/PP/lixeira são cortados.
- **O editor da visão agregada regrava grupos sem saber de meses.** O
  mensal é recusado lá na tela E em `aplicarEdicao`; não tire uma das duas.
- **A trava do par serviço × categoria é trigger no banco** e só confere
  quando serviço ou categoria mudam — é isso que deixa os orçamentos antigos
  com serviço Fee e categoria nacional continuarem editáveis.
- **"Par original" não é "par antigo".** No formulário, o par que o
  orçamento já tinha só destrava a categoria quando ela NÃO é a exclusiva
  do serviço. Sem essa conferência, editar um orçamento Fee/Fee mostrava a
  categoria como lista de uma opção, e não travada como na criação.
- **A agregada filtra Fee e Always On da lista de criação, não dos
  rótulos.** O card do orçamento mensal procura o nome da categoria em
  `nomesDeCategoria` (todas); usar a lista filtrada apaga "Fee" do card.
- **O rodapé da planilha do mês é "Total de outubro"** (`rotuloTotal`, que
  desce de `PlanilhaVersao` por `GruposSection` até a `ItensTable`).

Conferido no navegador em 14/09/2026, no `0-0001/26-09 · Teste Fee 4T/2026`:
criação com meses out–dez e sem grupo padrão; grupo e item no mês; cópia
out → nov; apagar e readicionar dezembro com o período acompanhando
(31/12 → 30/11 → 31/12); trimestre somando os meses; auditoria dos três
eventos; confirmação da troca de planilha (cancelada, nada gravado); card
em consulta na agregada; orçamento antigo Always On/Conteúdo com a
categoria aberta.

### Pendências do modelo mensal

- **Entrega 3:** envio para faturamento por mês, barra no rodapé do job,
  devolução, fluxo de caixa mensal, encerramento, e a trava de errata e
  save por mês.
- **Depois:** exportação e importação de planilha do mensal (hoje recusadas
  na versão, no projeto e fora do seletor de exportação); edição do mensal
  pela visão agregada (hoje só consulta); filtro de trimestres na agregada.

## ⚠️ Nota de 2026-09-14 — o resultado mostra a cadeia pelo modelo (decisão 072)

Ajustes de leitura depois do teste de ponta a ponta do internacional. Vale
também para as telas de job (a nota fica aqui para não colidir com trabalho
aberto no handoff de jobs).

| Arquivo | O quê |
|---|---|
| `_planilha/modelo-planilha.ts` | `CadeiaDoResultado`, `cadeiaDoConjunto`, `rotuloDosHonorarios` |
| `components/painel-resultado.tsx` | prop obrigatória `cadeia`; linhas internacionais e "Fee" pela cadeia |
| `jobs/[jobId]/realizado/job-totais-card.tsx` | passa a cadeia do modelo do job |
| `_totais/totais-projeto-card.tsx` · `jobs/projeto/.../projeto-totais-card.tsx` | `modeloPlanilha` em cada linha/job; "Honorários / Fee", linhas e rodapé pela cadeia |
| `agregado/editor-agregado.tsx` · `jobs/projeto/.../carregar-planilhas.ts` · `tipos.ts` | levam o `modeloPlanilha` até os cards |
| `[orcId]/meta-versao.tsx` | leitura com Cotação (e data), Compra e Venda |

**Armadilha:** `cadeiaDoConjunto` trata `mensal` (decisão 078) como não
internacional — o modelo mensal fecha pela cadeia nacional.

## ⚠️ Nota de 2026-09-14 — impostos do internacional travados, e a visão agregada cria o internacional com a cadeia (decisão 072)

| Arquivo | O quê |
|---|---|
| `_rascunho/salvar-em-lote.ts` | v1 do internacional com USD e int. taxes 18,02%, lendo o modelo da categoria no servidor |
| `agregado/editor-agregado.tsx` | rascunho internacional nasce com os mesmos padrões; passa `travarImposto` ao modal |
| `lib/data/impostos-da-vigente.ts` | **novo** — Impostos BR e int. taxes da vigente (ou padrões) |
| `versoes/actions.ts` | `atualizarVersao` recusa, `criarVersao` herda da vigente, sem `orcamentos.editar_impostos` |
| `versoes/importar-actions.ts` | versão nova importada herda da vigente sem a permissão |
| `agregado/actions.ts` | `aplicarEdicao` recusa mudar Impostos BR do internacional sem a permissão |
| `meta-versao.tsx` · `nova-versao-drawer.tsx` · `parametros-modal.tsx` · `abas-versoes.tsx` · `[orcId]/page.tsx` · `agregado/page.tsx` | campos travados na tela |

### Armadilhas

- **A trava é só do internacional.** O imposto das versões nacionais segue
  livre para quem edita a versão — decisão explícita do Tiago.
- **São quatro portas.** Quem criar um quinto caminho que grave
  `percentual_imposto` ou `percentual_int_taxes` de versão internacional
  precisa da mesma checagem — a tela travada não basta.
- **Não dá para testar o travado com os usuários atuais**: todos são
  administradores.

## ⚠️ Nota de 2026-09-14 — coluna USD na planilha do job (decisão 072)

| Arquivo | O quê |
|---|---|
| `_planilha/grade-job.tsx` | `ColunasJobVisiveis.moedaEstrangeira`: um `<col>` a mais no ORÇADO, peso próprio, piso +100px e `totalDeColunasJob` + 1 |
| `jobs/[jobId]/realizado/job-item-realizado-table.tsx` | prop **obrigatória** `moedaEstrangeira`; faixa ORÇADO com 5, cabeçalho com cadeado, célula no item, no grupo e no total; `COLUNA_MOEDA` na navegação |
| `jobs/[jobId]/realizado/job-realizado-section.tsx` · `financeiro/abertura-de-job/[jobId]/planilha/planilha-conferencia.tsx` | passam a moeda de `configDaPlanilha` |

**Armadilha:** a coluna vive dentro do ORÇADO. Com o bloco escondido pelo
"Exibir", ela sai junto — `larguraMinimaJob` e `totalDeColunasJob` só a
contam com `orcado` ligado.

## ⚠️ Nota de 2026-09-14 — importação não engole mais item chamado "Total…" (decisão 063)

`lib/importacao/parser-oficial.ts` · `ehLinhaResumo`: a linha de fechamento
passa a exigir as colunas **A e B vazias** (antes, só a A). Na exportação
do ERP a A dos itens é vazia, e item com "total", "imposto", "honorários",
"subtotal" ou "faturamento" no nome sumia da importação da versão (e da
visão agregada) sem aviso. O `parser-projeto.ts` não tinha o defeito: ele
só procura o rótulo na coluna E, que no item é o D/M.

## ⚠️ Nota de 2026-09-14 — o código do projeto segue o maior do prefixo, não a contagem do cliente

**O que estava errado:** `gerarCodigoProjeto` (`lib/codigos/projetos.ts`)
calculava o sequencial como a *quantidade* de projetos do cliente no ano
+ 1, e isso colidia com código que já existia por dois caminhos:

1. **Buraco na numeração.** Pevetech tinha 5 projetos em 2026
   (0-0001/26, PEVETE-0001, 0003, 0004 e 0006): a contagem dava
   PEVETE-0006/26, que já existe — **nenhum projeto novo da Pevetech era
   criado** (`uniq_projetos_codigo_por_tenant`).
2. **Projeto que troca de cliente.** `atualizarProjeto` grava `cliente_id`
   e o código fica: HITLAB guarda NOV-0001/26 e SEBRAE guarda NOV-0004/26.
   Contando por cliente, o Novo não os enxerga, e a sequência dele esbarra
   neles (o Novo tem 1 projeto hoje, NOV-0003; o segundo seria NOV-0002,
   o terceiro NOV-0003 — já existe).

E um terceiro, menor: o ano saía de `new Date(dataInicio).getFullYear()`,
que em fuso atrás de UTC transforma 01/01/2026 em 2025.

**O que mudou** (regra escolhida pelo Tiago em 14/09/2026): o sequencial é
o **maior entre** a contagem de projetos do cliente no ano + 1 (o número
continua dizendo quantos projetos o cliente tem) e o **maior número já
usado naquela sigla e ano, em qualquer cliente**, + 1 (o espaço que o
índice único protege). Nunca colide, e número não volta a ser usado. O ano
sai do texto da data. `gerarCodigoProjetoFinanceiro` usa a mesma função
(`proximoCodigoDeProjeto`) sobre `projetos_financeiro`, que tinha o
problema 1 com o cliente Novo (NOV-0001 e NOV-0003 → a contagem dava
NOV-0003).

Com os dados de 14/09/2026, os próximos códigos de 2026 ficam: produção —
Pevetech PEVETE-0007, Novo NOV-0005, HITLAB HIT-0002, SEBRAE SEBRAE-0002,
AMBEV AMB-0003; financeiro — Novo NOV-0004, Pevetech PEVETE-0007, AMBEV
AMB-0003. Os códigos existentes não mudam.

## ⚠️ Nota de 2026-09-14 — Fee e Always On: aprovação e envio para abertura (decisão 078, entrega 2)

**Na branch `feat/planilha-mensal`, sem merge:** vai para o main junto com a
entrega 3 (Tiago, 14/09/2026). Regras na
[078](../decisions/078-orcamento-mensal-fee-e-always-on.md); o lado do job
no HANDOFF_JOBS.

| Arquivo | O quê |
|---|---|
| `lib/validations/versoes.ts` | `bloqueioAprovacaoVersao` ganhou `mesesSemItens` (obrigatório; `null` fora do mensal) |
| `lib/data/meses-versao.ts` | `mesesSemItens` (a tela conta sobre o que já buscou) e `mesesSemItensDaVersao` (o servidor relê o banco) |
| `versoes/actions.ts` | `aprovarVersao` recusa mês sem item |
| `[orcId]/page.tsx` | `FluxoAbertura` saiu da bifurcação do mensal: a barra de aprovação e abertura aparece nos três modelos |
| `fluxo-abertura.tsx` · `enviar-job-modal.tsx` | `mesesSemItens` e `periodoTravado` (início e fim desabilitados no modal) |
| `abertura-actions.ts` | a recusa do mensal saiu; no lugar, início e fim precisam ser os do período do orçamento |

### Conferido

No `0-0001/26-09 · Teste Fee 4T/2026`:
- **Mês vazio:** com dezembro vazio, a barra travou "Aprovar versão" com "Dezembro não tem itens…", e `aprovarVersao` chamada pelo console recusou com a mesma frase.
- **Aprovação:** dezembro foi preenchido copiando novembro, e a versão foi aprovada pela tela.
- **Datas:** no modal de envio, início e fim vieram desabilitados. `enviarJobParaAbertura` chamada pelo console com outra data de início recusou.
- **Envio:** pela tela criou o **JOB-0034**, depois do hotfix do código de job. Os três itens copiados apontam para os grupos de outubro, novembro e dezembro, e o orçamento foi a `job_criado`.

No `0-0001/26-10 · Teste troca de planilha`, a troca de planilha foi confirmada nos dois sentidos:
- **Nacional → Fee:** os grupos foram para o 1º mês.
- **Fee → Evento:** só o 1º mês ficou, e o item de novembro foi apagado.

As duas trocas ficaram na auditoria.

### Armadilhas

- **O `FluxoAbertura` fica fora da bifurcação mensal × outros.** Até a entrega 2 ele estava dentro do ramo não mensal, e versão de Fee/Always On não tinha como ser aprovada pela tela. Ele precisa ser o último filho da página, por causa do `sticky`.
- **Mês só com grupo vazio conta como mês sem item.**

## ⚠️ Nota de 2026-09-15 — Fee e Always On: exportar e importar planilha (decisão 078)

Regras em [078](../decisions/078-orcamento-mensal-fee-e-always-on.md), seção "Excel do mensal".

**O que mudou:**

- **Exportação:** `lib/exportacao/planilha-orcamento-mensal.ts` gera a planilha do mensal — um bloco por mês com o fechamento até "FATURAMENTO DE <MÊS>" e o "RESUMO DO TRIMESTRE" no fim. As duas rotas (`versoes/[versaoId]/export` e `[projetoId]/export`) passaram a gerar o mensal; a do projeto só junta mensal com mensal. O "Exportar" da versão destravou e o mensal voltou aos seletores do projeto e da agregada.
- **`lib/exportacao/planilha-orcamento.ts` refatorado** em peças exportadas (`prepararAbaOrcamento`, `escreverTituloDeSecao`, `escreverGrupos`, `escreverFechamento`, `marcasDaSecao`). A exportação nacional e as leituras dos dois parsers foram comparadas célula a célula antes e depois (script no scratchpad da sessão): idênticas, fora os campos novos de mês.
- **Marcas ocultas novas:** `mes:YYYY-MM-01` (título do mês) e `resumo:` (fim da leitura).
- **Importação do projeto:** `parser-projeto.ts` lê o mês de cada grupo e atravessa o fechamento de cada mês; `planejarSecao` casa grupo pelo nome só no mesmo mês e conta grupo que mudou de mês (`gruposMudadosDeMes`); `conferirMesesDaSecao` recusa meses diferentes dos da vigente; a v+1 copia os meses antes dos grupos. `GrupoAtual` e `GrupoLido` ganharam `mes` obrigatório.
- **"Importar planilha" da versão:** `parseOficial(buf, { mensal: true })` e `casarBlocosComMeses` (`lib/importacao/meses-da-planilha.ts`). O botão do mensal fica na régua de meses, ao lado do "Editar meses" (`ReguaMeses` ganhou o slot `acao`).
- **Testes:** `lib/importacao/mensal.test.ts` (8) — fechamento por mês, volta pelos dois parsers, diff com mês, conferência de meses, planilha no layout da aba SUL e recusa sem blocos.

**Testado em 15/09/2026** (dev server na 3011, Projeto Teste):

- Exportação da versão do `0-0001/26-09` pela rota: três meses, cada um fechando em R$ 16.701,88, resumo R$ 50.105,63 — o faturamento do JOB-0034.
- `0-0001/26-13 · Teste Excel Fee 4T/2026` criado pela action do formulário (período 4T/2026). A v1 foi sobrescrita pelo drawer com uma planilha no layout da aba SUL: 4 grupos nos meses certos, tipo, orçado e planejado da planilha, janeiro fora do trimestre ignorado com aviso.
- Exportação do projeto com o `-13`, editada (novembro R$ 9.000 → R$ 9.900 e um item novo em dezembro) e importada pelo "Importar" do projeto: v2 com os meses copiados, planejado de novembro preservado (R$ 8.000), item novo com planejado zero; preview "1 alterada · 1 nova · R$ 30.500,00 → R$ 33.400,00".
- A mesma exportação com dezembro marcado como janeiro de 2027 foi recusada no preview, sem gravar nada.
- A planilha real "INTERNA - DRE + Planilhas Ânima 2026.xlsx" lida por script: aba SUL (com aviso das abas SP, NENO e MGRJ), 12 meses, EQUIPE e VERBA por mês.

**QT 0 vale (decisão do Tiago, 15/09/2026):** na planilha interna, QT 0 marca item listado sem cobrança no mês. A migration `20260915100001` trocou `itens_quantidade_positiva` (> 0) por `itens_quantidade_nao_negativa` (>= 0); `itemSchema` aceita zero e os dois parsers deixaram de trocar 0 por 1 (só QT negativo vira 1). O padrão de item novo continua 1; D/M segue > 0; a quantidade da PP não mudou. Teste em `mensal.test.ts`.

## ⚠️ Nota de 2026-09-16 — as telas de projeto e de orçamento perderam a largura própria (decisão 085)

`/orcamentos/[projetoId]` (era `max-w-7xl`, 1280px) e `/orcamentos/[projetoId]/[orcId]` (era `max-w-[1370px]`) não têm mais `max-w` nem `mx-auto` no container: ocupam a largura do layout, cujo teto subiu no mesmo dia de 1600 para 1680px (1616px de conteúdo). A regra de larguras de `docs/09-identidade-visual-ui.md` foi revista junto — tela principal não define largura; formulário continua `max-w-3xl`. Medido em viewport de 1840px no `0-0001/26`: as duas telas com 1616px e sem rolagem horizontal (com o teto antigo, a planilha do orçamento tinha 1410px e a calha ficava dentro da página).

## ⚠️ Nota de 2026-09-16 — Fee e Always On: edição pela visão agregada (decisão 078)

Regras em [078](../decisions/078-orcamento-mensal-fee-e-always-on.md), seção "Edição pela visão agregada". Até esta data o orçamento mensal era só consulta na agregada. Agora ele edita grupos e itens dentro dos meses.

**O que mudou:**

- **`_rascunho/tipos.ts`:** `GrupoRascunho.mesId` e `GrupoEdicaoPayload.mesId` são obrigatórios (`null` fora do mensal), e `OrcamentoRascunho.meses` traz os meses da versão.
- **`agregado/page.tsx`:**
  - lê `versoes_orcamento_meses` por versão;
  - o nome do grupo perdeu o sufixo "· Out";
  - `motivoBloqueio` não trava mais o mensal pelo modelo (as travas de status continuam).
- **`agregado/actions.ts` (`aplicarEdicao`):**
  - saiu a recusa do mensal;
  - o grupo novo do mensal precisa de um `mesId` da própria versão e grava `mes_id`;
  - o grupo que já existe não muda de mês;
  - a auditoria leva `modelo`.
- **`_rascunho/orcamento-card.tsx`:** no mensal, o card empilha um bloco recolhível por mês, cada um com:
  - o faturamento do mês no cabeçalho;
  - uma `ItensTable` com "Total de <mês>" e "Novo grupo em <mês>";
  - o link "Editar meses na tela do orçamento".

  O convite "Importar planilha / Criar planilha" não aparece no mensal.
- **`agregado/editor-agregado.tsx`:**
  - `novoGrupo(orcId, mesId)`;
  - `mesId` no payload;
  - `askSair` passou a guardar o destino, e o link do card usa a mesma pergunta "Sair sem salvar?" do Cancelar.

**Testado em 16/09/2026** (dev server do worktree na 3012, Projeto Teste, `0-0001/26-13` v2):

- **Leitura:** a agregada mostra os três meses com os faturamentos da régua da tela do orçamento (outubro R$ 16.254,50, novembro R$ 13.779,05, dezembro R$ 16.005,96).
- **Criação:**
  - "Novo grupo em novembro" com o item "Mídia paga" (A; R$ 1.500 orçado, R$ 1.200 planejado);
  - o cabeçalho de novembro foi a R$ 14.002,73, o mesmo valor que a régua mostrou depois de salvo;
  - no banco, o grupo ficou com `mes` 2026-11-01 e os outros quatro grupos continuaram nos meses deles;
  - auditoria `origem: visao_agregada`, `modelo: mensal`.
- **Aviso de saída:** com a alteração por salvar, o link "Editar meses" abriu "Sair sem salvar?".
- **Remoção:** o grupo removido pela agregada saiu do banco (`grupos_removidos: 1`), e o `-13` voltou ao estado de antes.
- **Orçamento travado:** o `0-0001/26-09` (job criado) aparece só para consulta, com os meses empilhados, sem "Novo grupo" e sem o link.
- **Não exercitado:** a recusa do servidor para um grupo novo sem mês (payload forjado) foi conferida só pelo código.

## ⚠️ Nota de 2026-09-17 — O Exportar ganhou o modo "Interna" (decisão 088)

[Decisão 088](../decisions/088-a-planilha-interna-sai-pelo-exportar.md). A
exportação **para o cliente não mudou**: sem `?modo=interna` as duas rotas
(`/api/orcamentos/[projetoId]/export` e a da versão) devolvem exatamente a
planilha de sempre.

**O que é novo no orçamento:**

- **Popover da versão** (`acoes-versao.tsx`): duas opções, "Para o cliente"
  (marcada por padrão) e "Interna". A segunda acrescenta `?modo=interna` ao
  link, e o arquivo sai como `interna-<código>-v<n>.xlsx`, aba "Interna".
- **Menu do projeto e da agregada** (`exportar-orcamentos-menu.tsx`):
  segmento "Para o cliente | Interna" no topo. No modo Interna o **job
  aberto entra** (sai a versão aprovada, sem realizado) e o aviso vermelho
  vira uma nota explicando o que sai; a confirmação de "orçamento aprovado"
  não aparece, porque ali a versão aprovada é justamente o que se quer. As
  travas de mistura de modelo e de câmbio continuam valendo.
- **A planilha do cliente ganhou** (aprovado junto): seis sub-totais por
  tipo (A com AR, e F separado de FI), o nome do grupo repetido na coluna A
  de cada item, a paleta de um tom por parte e o fim do amarelo do
  internacional. Ela continua fechando no FATURAMENTO.

**O que a interna traz:** orçado (A..G), planejado (H..L) com rentabilidade
por linha, e o fechamento com os seis sub-totais, TOTAL, IMPOSTO,
HONORÁRIOS e VALOR DO JOB — mais as linhas de save quando existem. No
mensal, um bloco por mês (faixa do mês, faixas e cabeçalho repetidos) e o
resumo do trimestre por tipo de custo. **Com mais de um orçamento no
arquivo**, cada um fecha no seu valor do job e o arquivo termina numa faixa
"RESUMO" com o VALOR DO JOB TOTAL (`somarFechamentosInternos`) — a do
cliente continua com um fechamento único agregado.

**Importação:** a interna do orçamento **volta pelo Importar**. A coluna
oculta dos ids não é mais necessariamente a H — `acharColunaDeMarcas`
(`lib/importacao/coluna-marcas.ts`) acha a coluna pela marca `interna:…` da
linha 1 e cai na H quando não há marca, então as planilhas já enviadas
continuam entrando. ⚠️ Quem mexer nos parsers precisa saber de três
mudanças: faixa e cabeçalho repetidos são ignorados; o título da seção e o
do mês passam **antes** do primeiro cabeçalho; e o fechamento — inclusive o
do RESUMO — encerra a **seção**, não o arquivo (é o que permite um
fechamento por orçamento na interna do projeto, e o que conserta a mensal
do cliente com vários orçamentos). Testes em
`lib/importacao/interna.test.ts`.

**Permissão:** `orcamentos.exportar` para a interna do orçamento, conferida
na rota (a planilha do cliente segue sem checagem própria, como era).

---

## ⚠️ Correção (2026-09-17) — o GP não conseguia enviar job para abertura

**Relato:** um GP abriu "Enviar job para abertura" no orçamento
`AMB-0003/26-01`, não conseguiu concluir e mandou um print com campos em
vermelho. Conferido no navegador **logado com o papel `gerente_producao`**
(não como administrador) — é o que revelou a causa.

**O que ele via, e ninguém mais:**

- `GP Responsável` e `Produtor Responsável` como "— não informado";
- a faixa âmbar "Complete antes de abrir o job: GP responsável (no
  orçamento), Produtor responsável (no orçamento)";
- **"Confirmar dados" inerte**: `handleConfirmar` sai cedo quando
  `herdadosIncompletos` devolve algo, e a faixa fica no fim de um
  formulário que rola — longe do botão. Sem mensagem, sem toast.

**Causa (banco, não tela).** A RLS de `profiles` só liberava o perfil dos
colegas para `administrador`. Para GP, produtor, financeiro e freelancer
**todo embed `profiles!...(nome)` voltava nulo** — 42 consultas no app. O
formulário usava o *nome* do GP como prova de que o orçamento estava
completo; sem nome, cadastro "incompleto". Enquanto todos eram
administrador o defeito não existia na prática.

**Correções:**

1. `supabase/migrations/20260917190001_perfil_do_colega_visivel_no_tenant.sql`
   — política `profiles_select_membros_do_tenant`: membro ativo lê o
   perfil dos demais membros ativos do mesmo tenant, por
   `public.e_colega_de_tenant(uuid)` (`SECURITY DEFINER`, porque a policy
   não enxerga o que a RLS de `tenant_members` esconde). Aditiva: a
   política antiga de administrador continua no lugar, agora como
   subconjunto. Detalhes em `docs/02-seguranca-auth-rls.md`.
2. `enviar-job-modal.tsx` — `HerdadosJob` ganhou `produtoId`, `gpId` e
   `produtorId` (**obrigatórios**, nunca opcionais), e
   `herdadosIncompletos` passou a olhar os ids. É exatamente o que
   `enviarJobParaAbertura` confere no servidor (`projeto.produto_id`,
   `orc.gp_responsavel_id`, `orc.produtor_id`). **Trava de tela não se
   apoia em nome** — nome depende de leitura; id, não.
3. `page.tsx` do orçamento — `produto_id` cru entrou no `select` do
   projeto, ao lado do embed `produto`.

**Contato de cobrança — asterisco por campo.** O rótulo "Contato de
cobrança \*" sozinho não dizia qual das três caixas era obrigatória. A
seção ganhou cabeçalho de colunas: **Nome \*** · **Número** ·
**E-mail \***.

⚠️ **O asterisco é a única marcação — "opcional" não se escreve** (Tiago,
17/09/2026). A primeira versão trazia "Número · opcional" no rótulo e no
placeholder; coluna sem asterisco já quer dizer opcional, então era a
mesma informação três vezes. `RotuloContato` ficou só com `obrigatorio`, e
o placeholder do número é "Número". A linha de apoio também perdeu o
"Número é opcional". Vale para qualquer campo novo desta tela.

O cabeçalho some abaixo de `md`, onde a grade vira uma coluna só e os
rótulos ficariam longe das caixas — nessa largura o diálogo inteiro já
degrada (3 colunas viram 1) e ele é de uso desktop.

**Verificação (navegador, ao vivo):**

- Como **GP** (usuário de teste `gerente_producao`), viewport 1024×768 —
  a mesma geometria do print: nomes preenchidos, faixa âmbar some,
  cabeçalho com os asteriscos, os quatro calendários abrem (viram para
  cima quando não cabem embaixo) e o envio criou **JOB-0036**
  (`aguardando_abertura`, `created_by` = o GP, 1 contato gravado).
  Cancelado em seguida pelo fluxo real — orçamento voltou a `aprovado`.
- Como **administrador**: mesma tela sem regressão (asteriscos, nomes,
  sem faixa).
- Lista de Projetos & Orçamentos vista pelo GP: a coluna "GP RESPONSÁVEL"
  voltou a trazer nome (Debora Brito, Lufa, Tiago…) — antes vinha vazia
  para qualquer não-administrador.
- `tsc --noEmit`, `next lint` e `npm run build` limpos.

**Ponta solta:** a faixa âmbar continua no fim do formulário. Se um
orçamento realmente estiver sem marca/GP/produtor, o "Confirmar dados"
segue calado para quem não rolar até lá. Vale um aviso junto do botão —
não entrou aqui para manter a correção pequena.

---

## ⚠️ Nota de 2026-09-18 — O "+" do Cliente só aparece para quem pode cadastrar

Complemento da [decisão 089](../decisions/089-lista-longa-se-busca-e-o-codigo-do-cliente-nao-aparece.md)
(§6), no formulário de projeto (`/orcamentos/novo` e a edição).

São **duas permissões**, e o gate segue o papel do botão:

| | quem tem | o que controla |
|---|---|---|
| `cadastros.clientes.inline` | Admin, **GP, Produtor** | o "+" do campo Cliente e o atalho *"Cadastrar «…» como cliente"* da busca sem resultado |
| `cadastros.clientes.editar` | só Admin | o **lápis**, que abre a ficha do cliente escolhido |

O **"+" ao lado de Marca** também é `.inline` (Admin, GP, Produtor): ele
deixou de abrir a ficha do cliente e agora abre o `NovaMarcaDialog` — um
campo, e a gravação é `adicionarMarcaAoCliente`, que só INSERE. A marca
criada entra na lista e fica escolhida. Renomear e inativar marca seguem
no cadastro do cliente, com o administrador.

A **busca do campo continua igual para todo mundo** — o GP e o produtor
escolhem cliente normalmente.

Quem não tem o gate não vê o botão, em vez de abrir o cadastro e ler "Você
não tem permissão para essa ação" no fim, como fazia. O texto de apoio
muda junto: *"Peça a um administrador para cadastrar."*

⚠️ **O `.inline` só CRIA.** Editar o cadastro de um cliente que já existe
continua sendo do administrador. O que o GP e o produtor ganharam é criar
cliente e acrescentar marca — que era o caso comum: **155 dos 157 clientes
ativos têm exatamente uma marca**, a PRD-01 do backfill.

⚠️ **Duas armadilhas que só a tela mostrou**, e que valem para qualquer
campo com "+" ao lado: o `Select` do Radix **descarta um `value` cuja
opção ainda não existe** (por isso a marca nova é escolhida em dois
tempos, num efeito); e um efeito que **avisa o pai e depois espera uma
promessa não pode ter cleanup que cancele** — o aviso re-roda o efeito, o
cleanup mata a resposta, e o dialog não abre sem erro nenhum. Decisão 089
§6b.

**Sem migration:** a RLS de `clientes`, `cliente_produtos` e
`cliente_portais` é por tenant e não olha papel. Só o gate da action
mudou.

⚠️ **Bug corrigido junto:** o submit do dialog subia para o formulário de
projeto (portal do Radix sai do DOM, não da árvore React). Ver decisão 089
§7 — todo formulário que possa abrir dentro de outro leva
`e.stopPropagation()`.

Conferido em 18/09/2026 como **GP Teste Claude**, com gravação real: o "+"
aparece, o cliente é criado (`created_by` = o GP) já com a PRD-01 do
trigger, fica escolhido no campo e a marca chega na lista sem recarregar;
o "+" da Marca abre o dialog de uma linha e a marca criada fica escolhida
(PRD-02 e PRD-03 no cliente "Teste"); o lápis não aparece. Os clientes e
as marcas de teste foram inativados. Como administrador, os dois botões
continuam lá.

---

## ⚠️ Nota de 2026-09-18 (2) — Acessos revistos, e o código do cliente virou automático

Quatro mudanças pedidas pelo Tiago no mesmo dia.

**1. Quem cadastra cliente.** O **produtor saiu**: `cadastros.clientes.inline`
é de Administrador e GP. Cliente é relação comercial da agência, e quem a
abre é o GP. O produtor continua criando orçamento e escolhendo cliente da
lista — o que some é o "+".

**2. Quem cadastra fornecedor.** O **freelancer entrou**:
`cadastros.fornecedores.inline` é de Admin, GP, Produtor e Freelancer. Ele
edita o realizado dos jobs dele e esbarra no mesmo fornecedor fora da
lista.

**3. "Gerente de Produção" virou "Gerente de Projeto"** na tela. O
identificador do banco continua `gerente_producao` — é valor de enum em
uso, e trocá-lo mexeria em dado de todas as frentes. Mudou o `roleLabel`
(`lib/types.ts`) e as 6 mensagens que citavam o papel por extenso.

**4. O código do cliente não é mais digitado.** Três letras tiradas do
nome fantasia, desempate pela próxima letra do alfabeto, e **congelado
assim que o cliente tem projeto** — a sigla está dentro dos códigos de
projeto já emitidos. Ver [decisão 092](../decisions/092-o-codigo-do-cliente-e-automatico-e-congela-no-primeiro-projeto.md),
que traz os números da base: **dos 160 clientes, 151 já usavam 3 letras e
só 5 batiam com a sugestão antiga, de 6**.

✅ **O backfill foi aplicado** (migrations `20260918180001` e
`...80002`), com o Tiago decidindo caso a caso — `FP` e `SF` ficaram com
duas letras, de propósito. É essa decisão que fechou o campo de vez: o
código é escolha de quem cadastra, não consequência do nome, e por isso
**numa edição ele nunca muda**. Corrigir um código é trabalho de
migration.

⚠️ **O projeto de teste mudou de código: `0-0001/26` agora é
`PEV-0007/26`** — mesmo projeto, mesmo cliente, mesmos 14 orçamentos e 8
jobs. O `CLAUDE.local.md` ainda cita o nome antigo.

⚠️ **`projetos_financeiro` entrou junto.** É da outra frente, mas usa a
mesma sigla do cliente; deixá-la de fora partiria o cadastro em dois.
Quatro linhas mudaram lá, e nenhum job mudou de código.

✅ **O SEBRAE virou `NOV`**, e para isso o "Beats Esquenta Festivals"
saiu do cliente de rascunho "Novo" e passou a ser da **AMBEV, marca
BEATS** — `NOV-0003/26` virou `AMB-0004/26`, com os 3 orçamentos e os 2
jobs. O "Novo" virou `NOO`. Decisão 092 §5c.

⚠️ **`jobs.produto` é TEXTO**, copiado do nome da marca na abertura do
job, e não uma FK. Mover um projeto de cliente NÃO o alcança, e uma
varredura do banco por `produto_id`/`marca_id` em `jobs` não acha nada —
foi a tela do JOB-0024 que mostrou "Marca Novo" depois da mudança.
**Depois de mover projeto de cliente, abra um job.**

✅ **Os projetos com sigla `0-` também saíram** (decisão 092 §5d). Eram
três, e os jobs mostraram que não eram o mesmo caso: dois eram o par do
IMC Stella Artois, que só errava a sigla (viraram `AMB-0005/26`); o
terceiro, "Projeto Teste 1" no financeiro, tinha os jobs do `PEV-0007/26`
e estava no cliente ERRADO — foi para o Pevetech.

> **Para achar esse tipo de erro, compare o cliente do par pelas duas
> tabelas.** `projetos` e `projetos_financeiro` guardam o mesmo trabalho,
> e o job é o que os liga: `j.projeto_id` x `j.projeto_financeiro_id`.
> Hoje não há nenhum descasado.

✅ **A "Operação HitLab 2026" também** — os dois lados viraram
`HIT-0001/26`, do HITLAB (092 §5e). **Com ela, a varredura não acha mais
nenhuma divergência entre a sigla do projeto e o código do cliente**, nas
duas tabelas.

✅ **O cliente "Novo" foi apagado** (092 §5f). Era o cadastro de rascunho
— sem CNPJ, nome "Novo" — que originou as três correções do dia. Restam
156 clientes, todos com marca padrão.

> **O cadastro de rascunho é a origem, não o sintoma.** As três
> divergências de sigla vieram de projetos abertos sob um cliente genérico
> e transferidos depois. Cadastrar o cliente de verdade na hora é o que o
> "+" do campo Cliente passou a permitir ao GP (decisão 089 §6).

Conferido no navegador em 18/09/2026, com gravação real no Pevetech (nome
alterado e restaurado; o código continuou `PEVETE`), e como GP — a sidebar
já diz "GERENTE DE PROJETO".

---

## ⚠️ Nota de 2026-09-21 — "Composto por" em % do valor do job; Moeda e Câmbio fora do nacional (decisão 095)

**O que mudou na tela da versão:**

- **Linha de parâmetros (`meta-versao.tsx`)** — no nacional ficam só
  **Honorários** e **Impostos**, na leitura e no "Editar". Moeda e Câmbio
  saíram: planilha nacional é sempre em reais (no banco, as 15 versões eram
  `BRL` / `1,0000`). O internacional não mudou. A prop `taxaCambio` do
  `MetaVersao` deixou de existir; `moeda` fica só para formatar o custo de
  transação do internacional. As colunas `moeda` e `taxa_cambio` continuam no
  banco e a `atualizarVersao` continua aceitando-as — campo não enviado
  preserva o valor, como já era no internacional.
- **Card de Totais → "Composto por"** — a coluna da direita virou a parcela em
  **% do valor do job** (com legenda), e soma no Resultado geral:
  9,1% + 16,4% = 25,5% no `TES-0001/26-01` v3. A taxa de honorários (12,0%) e a
  rentabilidade sobre o orçado (21,5%) foram para junto do rótulo de cada
  linha. Antes as duas ficavam à direita, cada uma numa base, e a soma (33,5)
  não batia com o número de baixo.
- A mesma mudança entrou no `components/painel-resultado.tsx` (Totais do job e
  visões agregadas), para o bloco não ter duas leituras entre orçamento e job.

**Onde está a conta:** `composicaoDoResultadoGeral` em
`lib/calculos/versao-totais.ts`, com o ajuste de arredondamento que faz a soma
bater com o Resultado geral escrito na tela (decisão 095 §3). Testes:
`node --import tsx --test lib/calculos/composicao-resultado.test.ts`. A coluna
é o componente `components/percentual-do-job.tsx`, de largura fixa, para as
duas porcentagens caírem uma sob a outra.

**Conferido:** tsc e lint limpos; na tela, `TES-0001/26-01` v3 (leitura e modo
"Editar") e JOB-0025 (8,6% + 71,1% = 79,7%). O painel do navegador estava
oculto na sessão, então a conferência foi pelo DOM e pelas medidas, sem
captura de tela.

---

## ⚠️ Nota de 2026-09-21 (2) — Só a alíquota de 19,53% fica disponível (decisão 096)

`ALIQUOTAS_IMPOSTO` (`lib/impostos.ts`) passou a `[19.53]`: a de 24,269914 saiu
dos quatro seletores e da trava da aprovação, que leem da mesma lista. Nenhuma
versão no banco a usava (14 em 19,53, 1 zerada) — nenhum dado mudou. Para
trazê-la de volta basta recolocar o valor no array; a coluna já comporta os
seis decimais. Conferido na tela: o seletor da linha de parâmetros do
`TES-0001/26-01` v3 abre só com "19,53%".

## ⚠️ Nota de 2026-09-21 — o card de Totais do internacional segue o design (decisão 072)

| Arquivo | O quê |
|---|---|
| `_planilha/cadeia-internacional.tsx` | a cadeia numa caixa azul com globo e o Valor do job numa caixa própria (com "Save gerado" só com save); a nota sob a cadeia saiu. Novas exportações: `NotaDaConversao` e `TextoSaveInternacional`, para a legenda |
| `_planilha/blocos.ts` | `CADEIA_INTERNACIONAL`: as cores da caixa, a partir do azul do ORÇADO |
| `components/legenda-fechamento.tsx` | prop `nota`, a frase que fecha o primeiro tópico (a conversão para a moeda estrangeira) |
| `versoes/[versaoId]/totais-card.tsx` | sub-totais do internacional com o realce do design; "(retidas no exterior)" apagado; legenda com a nota e, com save, o tópico da mesma cadeia |
| `jobs/[jobId]/realizado/job-totais-card.tsx` | a mesma nota e o mesmo tópico de save na legenda do job internacional |

Conferido no navegador no `TES-0001/26-03` (internacional, compra 5,50):
sem save, o card sai com a caixa azul, o Valor do job de R$ 8.488,80 e a
conversão no fim da legenda; marcando a única linha como save (e
desmarcando depois), aparecem o "Save gerado" de R$ 5.000,00, o botão Save
e o tópico da mesma cadeia. A planilha do job internacional não foi aberta
no navegador — não há job internacional no projeto de teste hoje.

Ajuste final do Tiago, no mesmo dia: os parênteses de Int. taxes e Impostos
BR na cadeia mostram só o percentual ("(18,02%)", "(19,53%)"), sem o
"· gross-up" do design. Aprovado assim.

---

## ⚠️ Nota de 2026-09-21 (3) — "Novo grupo" deixou de abrir diálogo

Pedido do Tiago: criar grupo tem que ser como renomear o primeiro grupo — o
campo abre no próprio lugar, sem pop-up.

- `novo-grupo-drawer.tsx` virou **`novo-grupo-inline.tsx`** (`NovoGrupoInline`).
  O gatilho "Novo grupo" se transforma no campo de nome, com a mesma forma do
  renomear de `NomeDoGrupo` (`grupo-linha.tsx`): campo de 28px, ✓ vermelho, ✕,
  **Enter cria, Esc desiste**, erro na própria linha. Vale para as duas
  variantes — a tracejada (linha "o grupo novo entra aqui", onde o grupo
  aparece depois de confirmar) e a sólida do estado vazio.
- **O grupo só é criado na confirmação.** Não existe grupo provisório gravado
  com nome padrão: o nome é único por versão (`uniq_grupo_nome_por_versao`), e
  um "Novo grupo" esquecido travaria o próximo. Desistir não deixa rastro. A
  server action (`criarGrupo`) não mudou.
- No modelo mensal o mês, que aparecia na descrição do diálogo, foi para o
  texto do campo ("Nome do grupo em julho"); o `mes_id` segue indo no envio.
- Os editores de rascunho (`_rascunho`, visão agregada) não mudaram: lá o
  grupo já nascia local, como "Novo grupo N", sem diálogo.

**Conferido na tela** (`TES-0001/26-03`, rascunho): abre sem diálogo e com
foco; Esc fecha sem criar; nome repetido mostra "Já existe um grupo com esse
nome nesta versão." na linha; nome novo cria o grupo no lugar da linha
tracejada e o botão volta. O grupo do teste foi removido pela lixeira. tsc e
lint limpos.

---

## ⚠️ Nota de 2026-09-21 (4) — Planilha vazia já abre pedindo o primeiro agrupamento (decisão 098)

Continuação da nota (3), agora valendo para todo modelo — inclusive Fee e
Always On, mês a mês.

- **`planilha-versao.tsx`** — o cartão "Nenhum grupo ainda" com botão saiu. A
  planilha editável sem agrupamento renderiza a própria `GruposSection`
  (cabeçalho, linha tracejada, total), e o `NovoGrupoInline` nasce **aberto**
  (`abrirDeInicio`), com "Nomeie o agrupamento" ao fundo. A `key`
  (`mês:vazia?`) faz o estado renascer ao trocar de mês na régua. Só a versão
  TRAVADA sem agrupamento mostra aviso ("Nenhum agrupamento nesta versão."). A
  prop `acaoDoVazio`, que ninguém passava, foi removida; a variante "sólida"
  do gatilho também, por falta de uso.
- **`[projetoId]/actions.ts` (`criarVersaoInicial`)** — a v1 nacional **deixou
  de gravar o "Novo grupo" padrão**. Nenhum modelo nasce com agrupamento: ele
  só existe depois de nomeado. Os meses do modelo mensal seguem nascendo do
  período, sem grupo — que é o que o "Copiar itens de outro mês"
  (`copiar_mes_da_versao`) exige do destino. Por isso não houve migration nem
  backfill.
- **`grupos-section.tsx`** — "Recolher todos" some enquanto não há
  agrupamento (ele leria "Expandir todos").
- **`itens-table.tsx`** — o texto de apoio da linha tracejada, sem
  agrupamento, vira "dê um nome ao primeiro agrupamento para lançar os itens".

**Conferido na tela:** `HIT-0001/26-03` (Always On, 3 meses vazios — só
leitura): julho abre com a planilha e o campo; trocar para agosto reabre o
campo com foco e o rótulo do mês. Orçamento novo de Ativação criado pelo
formulário (`TES-0001/26-06`): nasceu com 0 grupos, abriu com o campo focado,
e nomear criou o agrupamento com a linha "Novo item" e o "Recolher todos" de
volta. tsc e lint limpos.


## ⚠️ Nota de 2026-09-22 — o save do orçamento segue para aprovação na abertura (decisão 099)

Regra completa em `docs/decisions/099-aprovacao-de-save.md`. A tela do
orçamento não muda, exceto:

- o texto do estado vazio da aba Consumir ("Este cliente ainda não tem saldo
  de save aprovado…") e o apoio do "Total gerado em save" no envio para
  abertura;
- a lista de saldos só tem save **aprovado** pelo financeiro;
- **aprovar a versão** confere o saldo aprovado dos consumos dela (e o banco
  revalida: a versão aprovada passa a segurar saldo);
- **enviar para abertura** confere o saldo antes de criar o job e copia
  `save_marcado_por`, `save_marcado_em` e `planejado_antes_save` para a cópia;
- rotas que copiam linha em save (duplicar versão, importação) levam
  `planejado_antes_save`. Obs.: `duplicarVersao` nunca copiou a marca de save.

---

## ⚠️ Nota de 2026-09-23 — reenvio mostra o fechamento da cópia (decisão 099 §5)

- **Reenvio do job devolvido:** o formulário ("Fechamento do job
  devolvido") e a confirmação mostram o faturamento, o valor do job e o
  save da CÓPIA do job, que é o que o reenvio grava. Antes mostravam os da
  versão aprovada, e divergiam quando a produção mexia no save com o job
  devolvido. A página lê a cópia só nesse estado, dentro da onda 2.
- **Pop-up de save no orçamento em edição:** o "livre" não soma mais de
  volta o consumo da própria linha — consumo de versão não aprovada não
  entra no uso do saldo, então nunca foi descontado. No job e na versão
  aprovada (pop-up em leitura) a devolução continua.

## ⚠️ Nota de 2026-09-21 (5) — Moeda e Taxa de câmbio saem de "Nova versão" e de "Parâmetros das versões" (decisão 095 §6)

Completa a nota da 095: os dois campos ainda apareciam no drawer **"Nova
versão do orçamento"** (`nova-versao-drawer.tsx`) e no modal **"Parâmetros das
versões"** (`_rascunho/parametros-modal.tsx`, aberto pelo ícone de % do card na
visão agregada). Saíram dos dois, em todos os modelos: ali eles descrevem os
valores da planilha, sempre em reais. A `criarVersao` grava BRL / 1 quando os
campos não vêm; no modal os valores seguem no objeto pelo spread. Junto: o
`title` do ícone virou "Honorários e imposto deste orçamento", e a confirmação
do importador só cita "moeda e câmbio" no internacional.

`versao-editor-drawer.tsx` tem os mesmos campos, mas nenhuma tela o renderiza —
código morto, não mexido.

**Conferido na tela** (`TES-0001/26-06`): o drawer abre só com Honorários e
Impostos; a v3 criada por ele foi gravada com `BRL` / `1,0000` / 12% / 19,53%
(e abriu com o campo "Nomeie o agrupamento", que é o caminho "versão nova" da
098). O modal da visão agregada abre só com Honorários e Impostos. tsc e lint
limpos.


## ⚠️ Nota de 2026-09-24 — save no orçamento é de administrador e GP (decisão 099 §7)

- `orcamentos.marcar_em_save` (administrador e GP) existia na matriz, mas
  nada a conferia: o produtor marcava save e consumo pelo pop-up. Agora
  `marcarSaveDaLinha` e `salvarConsumoDeSave` conferem a permissão, e a
  planilha da versão, a mensal e a visão agregada recebem `podeMarcarSave`
  (obrigatória). Sem ela, o pop-up abre só para ver.
- O pop-up diz também no orçamento que o crédito só fica disponível para
  outros jobs depois que o financeiro aprovar, na abertura do job.
- Na matriz de permissões, as linhas passaram a se chamar "Gerar e
  consumir Save no orçamento" e "Gerar e consumir Save no job".


## ⚠️ Nota de 2026-09-25 — faixa do projeto no orçamento e na agregada (decisão 106)

- A primeira linha da tela do orçamento e da visão agregada é a **faixa do
  projeto** (`components/faixa-do-projeto.tsx`): seta e projeto num link só
  (o voltar de antes, para `/orcamentos/[projetoId]`), a aba Visão agregada
  e uma aba por orçamento. As abas de versão seguem abaixo, sem mudança.
- Entram os orçamentos da agregada — todos menos cancelados e recusados —
  e o aberto, sempre. Aprovado ou com job leva cadeado; em revisão, ponto
  âmbar.
- Na tela do orçamento, os irmãos vêm de `faixa-orcamentos.tsx`, consulta
  própria dentro de um `<Suspense>` cujo fallback é a mesma faixa sem os
  itens. A consulta da página não mudou.
- Na agregada, a faixa é montada no `page.tsx` e entra no `EditorAgregado`
  pela prop `faixa` (obrigatória).
- Navegar pela faixa com alteração não salva na agregada perde o rascunho,
  como o voltar de antes já perdia.
- ⚠️ **Revisto em 27/09/2026 (decisão 108):** seta e projeto deixaram de ser
  um link só — o voltar virou o botão "Voltar" e leva à página anterior; o
  chip do projeto segue levando à tela do projeto. E a agregada com
  alteração não salva agora pergunta antes de sair pelo voltar ou pela
  faixa.

## ⚠️ Nota de 2026-09-24 (2) — o item muda de lugar pela alça (decisão 104)

- **Planilha da versão e visão agregada:** alça (⋮⋮) no recuo do item, no
  hover da linha; arrastar leva o item para outra posição ou para outro
  agrupamento, com linha vermelha de destino e fantasma. Sobre grupo
  recolhido, o item vai para o fim dele. **⌥ Alt + ↑ ↓** faz o mesmo pelo
  teclado, na célula selecionada, e entrou na linha de dicas. Aviso com
  **Desfazer** (8 s).
- **Trava:** a mesma da edição de célula — some em versão aprovada ou
  cancelada e sem `orcamentos.editar`; `moverItem` confere de novo no
  servidor.
- **Gravação:** na versão, ao soltar (`moverItem` → RPC
  `aplicar_ordem_itens_versao`, migration `20260924200001`); na agregada, no
  "Salvar alterações", que agora lê a ordem atual e grava a ordem só do
  orçamento cuja sequência de itens mudou. Antes, mudar só a ordem ali não
  chegava ao banco.
- Arquivos: `app/(app)/_planilha/arrastar-linha.tsx` (gesto, alça, linha de
  inserção), `lib/calculos/ordem-itens.ts` (regra + testes), `itens-table.tsx`
  (`AdaptadorItens.mover`, obrigatório), `versoes/actions.ts`,
  `agregado/editor-agregado.tsx`, `agregado/actions.ts`,
  `_planilha/selecao.tsx` (dica).
- **Conferido na tela** (porta 3024, worktree): `TES-0001/26-07` (mensal:
  arrastar, Alt + ↓ / ↑, Desfazer); `TES-0001/26-01 v4` (troca de
  agrupamento com subtotais recalculados, grupo recolhido recebendo no fim,
  realce do grupo); `TES-0001/26-02` aprovada sem alça e com a action
  recusando pelo console (versão aprovada, posição inválida, item
  inexistente, grupo de outra versão); visão agregada (arrastar no rascunho,
  salvar grava só o `TES-0001/26-03`, Esc cancela sem sujar). Todas as
  ordens de teste foram devolvidas ao estado original. tsc, lint e 11 testes
  de `ordem-itens.test.ts` limpos.

## ⚠️ Nota de 2026-09-25 — o serviço Interno: só F · Interno, planejado = orçado e sem save (decisão 105)

- **Formulário do orçamento** (novo, editar e visão agregada): com o serviço
  Interno a Categoria lista as nacionais e a **Always On** (planilha mensal);
  a **Internacional** some. Nota abaixo do Serviço: "Investimento da
  California…". Passar um orçamento já preenchido para o Interno abre a
  confirmação "As linhas que já existem, em todas as versões, passam a ser
  F · Interno, com o planejado igual ao orçado…" (junto com a da planilha
  mensal quando as duas acontecem). `atualizarOrcamento` recusa antes de
  gravar se houver linha em save ou BV confirmado/recebido, e grava a
  auditoria `orcamento.virou_interno`.
- **Planilha da versão, mês, trimestre e visão agregada** (`ItensTable`, prop
  `interno` obrigatória): linha nova nasce FI; Tipo e planejado não abrem; o
  planejado mostra o orçado ao vivo; sem coluna, alça e chave de save.
  Na agregada, `itemDoInterno` normaliza o rascunho.
- **Importar planilha:** sem a pergunta "de onde vem o planejado"; o preview
  avisa que toda linha entra como F · Interno.
- **Enviar job para abertura:** com faturamento previsto zero (Interno ou
  não), "Data prevista para recebimento" fica travada em "Sem recebimento" e
  não é cobrada; a confirmação diz "Recebimento em: Sem recebimento".
  `enviarJobParaAbertura` decide pelo mesmo número e grava a data vazia.
- **Banco** (`20260925100001_servico_interno.sql`): marcas
  `investimento_interno` / `aceita_servico_interno`; o gatilho das linhas
  (`planejado_espelha_orcado`) faz FI, planejado = orçado e recusa save em
  todos os caminhos de escrita; `orcamento_entra_no_interno` converte na
  troca de serviço.
- Arquivos: `lib/categorias-do-servico.ts`, `orcamento-form.tsx`,
  `[projetoId]/actions.ts`, `itens-table.tsx`, `planilha-versao.tsx`,
  `grupos-section.tsx`, `planilha-mensal.tsx`, `importar-drawer.tsx`,
  `enviar-job-modal.tsx`, `fluxo-abertura.tsx`, `abertura-actions.ts`,
  `lib/validations/abertura-job.ts`, `agregado/editor-agregado.tsx`,
  `_rascunho/rascunho.ts`, `_rascunho/orcamento-card.tsx`.
- **Conferido na tela:** TES-0001/26-12 (Interno nacional) e TES-0001/26-13
  (Ativação convertido para Interno e depois para Always On mensal) — ver a
  decisão 105 §5.

## ⚠️ Nota de 2026-09-25 (2) — contato de cobrança opcional sem faturamento e a calha que remedia a cada tecla (decisão 105 §7)

- **Enviar job para abertura:** sem faturamento previsto, o contato de
  cobrança é opcional ("Opcional: o job não tem faturamento previsto.");
  linha começada ainda precisa de nome e e-mail. Servidor cobra o contato só
  com faturamento; lista vazia não grava nada em `jobs_contatos`.
- **Calha da planilha** (`itens-table.tsx`): `usePosicoesDaCalha` depende da
  estrutura das linhas, não da referência dos grupos. **Visão agregada:**
  `nosGrupos` preserva os orçamentos não editados. De 12–15 para 2–3
  medições de layout por edição; corrige o "Maximum update depth exceeded"
  visto na agregada.

## ⚠️ Nota de 2026-09-25 (3) — importação no Interno aceita linha sem tipo (decisão 105 §8)

- No orçamento Interno, a linha com valor e tipo em branco ou desconhecido
  entra como F · Interno (fora dele, continua descartada). Versão
  (`parseOficial` com `tipoFixo`), visão agregada (`ImportarPlanilhaModal.interno`)
  e projeto inteiro (`parsePlanilhaProjeto` com `orcamentosInternos`). Teste
  em `lib/importacao/tipo-fixo.test.ts`.

---

## ⚠️ Nota de 2026-09-25 — a coluna Save nasce recolhida (decisão 107)

- **Versão do orçamento (e a mensal):** a coluna Save nasce recolhida na
  alça lateral. Só abre sozinha quando alguma linha da versão gera ou
  consome save, ou quando a versão é "Orçamento de save".
- **Saiu o gatilho do saldo do cliente:** ter crédito disponível em outros
  jobs do cliente não abre mais a coluna. O saldo continua oferecido no
  pop-up de save da linha.
- A agregada do orçamento já seguia essa regra e não mudou.

---

## ⚠️ Nota de 2026-09-27 — botão Voltar (decisão 108)

- **Todas as telas de Orçamentos** trocaram o link cinza "Voltar para …"
  pelo botão contornado "Voltar" (`components/voltar/botao-voltar.tsx`),
  com o destino num balão ao passar o mouse. Lista de projetos, novo
  projeto, categorias, tela do projeto, novo orçamento, e a faixa do
  orçamento e da agregada.
- **O voltar leva à página anterior**, e não mais a um destino fixo. As
  abas da faixa do projeto não contam: do orçamento aberto pela faixa, o
  voltar leva para onde a pessoa estava antes de entrar no projeto. O
  destino fixo de antes virou a reserva, para quando não há página
  anterior (link colado, aba nova).
- **Faixa:** o voltar é o botão; o chip do projeto continua levando à
  tela do projeto.
- **Agregada com alteração não salva** pergunta "Sair sem salvar?" também
  no voltar e nas abas da faixa (antes perdia o rascunho sem aviso).
- **Tela do projeto** registra o nome ("TES-0002/26 · Teste Demo") para o
  balão de quem sair dela.
- **Cliente novo pelo "+" do projeto:** CNPJ de cliente ativo mostra
  "Usar este cadastro", que o escolhe no campo; cliente inativo fica só
  com o aviso. O "Abrir cadastro existente" trocava de página e perdia o
  projeto. Na página de Clientes o link continua.

---

## ⚠️ Nota de 2026-09-27 — dias/meses do orçado pode ser zero (decisão 109)

- **D/M zero vale, como a QT** (decisão 078): a edição da planilha, o
  editor do orçamento e a importação aceitam 0; negativo continua
  recusado. Item novo segue nascendo com QT 1 e D/M 1.
- **A importação não troca mais o 0 por 1.** Vazio ou ilegível vira 1;
  só o negativo vira 1 com aviso. O "Motion (Bonificado 100%)" da
  planilha da Budweiser (R$ 3.000 × 1 × 0) entra zerado, e o orçado
  importado bate com o TOTAL da planilha (R$ 152.775,00).
- **A aprovação não trava por QT ou D/M zero.** Quem analisa é o
  financeiro, na abertura. O R$ unitário zerado continua travando o
  "Salvar orçamentos" e a aprovação (decisão 011).
- Banco: migration `20260927100001` trocou `itens_dias_meses_positivo`
  (> 0) por `itens_dias_meses_nao_negativo` (>= 0). A nota de 15/09 dizia
  "D/M segue > 0"; não vale mais.
- Teste em `lib/importacao/dias-meses-zero.test.ts`.

---

## ⚠️ Nota de 2026-09-27 — importação de planilha em modal, com escolha de aba (decisão 110)

- **O drawer "Importar planilha" virou um modal no centro**, nas duas
  portas da versão e no editor do orçamento. O componente novo é
  `ImportarPlanilhaVersao` (`versoes/importar-planilha-versao.tsx`); o
  `importar-drawer.tsx` saiu.
- **O arquivo não passa mais pela Server Action:** o navegador o sobe para
  `<tenant>/envios/` no bucket `orcamento-importacoes`, e as actions
  recebem `{ path, nome, tamanho }`. Limite de 10 MB (era 1 MB na prática).
  `previewImportacao`, `confirmarImportacao` e `sobrescreverVersaoComPlanilha`
  trocaram o `FormData` por objeto: `{ envio, versao_id }` no preview e
  `{ envio, aba, origem_planejado }` na gravação.
- **O preview lê todas as abas** e devolve a tabela de abas mais o resumo de
  cada aba legível. A gravação lê só a aba escolhida, pelo nome exato.
- **O resumo perdeu os cartões de número:** os totais viraram a última linha
  da lista de grupos, com rentabilidade em R$ e %, em grafite.
- **Confirmação** só no substituir de versão com conteúdo, num pop-up.
- **Editor do orçamento:** o payload do "Salvar orçamentos" leva
  `envio: { path, nome, tamanho, aba }` no lugar de `arquivoCampo`.
- **Planilha modelo** para baixar em
  `GET /api/orcamentos/modelo-de-planilha`.

---

## ⚠️ Nota de 2026-09-28 — orçado zerado salva na agregada (revisão da decisão 011)

- O "Salvar" da agregada (orçamento novo do rascunho) **não barra mais item
  com R$ unitário orçado zerado**, como a tela da versão. A trava ficou só
  na aprovação da versão.
- Na importação, a pergunta "Manter o planejado da vN" some quando a versão
  de origem não tem itens (antes aparecia com "0 de N linhas casadas").

---

## ⚠️ Nota de 2026-09-25 — item que nasce em save não gravava (corrigido)

**De 22/09 a 25/09/2026, nenhum item de versão conseguia nascer em save.**
Com o "Orçamento de save" ligado, adicionar item dava "Não foi possível
adicionar o item."; na importação de planilha com linha em save, "não foi
possível gravar os itens.".

- **Causa:** o trigger `save_marca_autor_e_planejado()` (migration
  `20260922140001`, decisão 099) testava
  `tg_table_name = 'jobs_itens_orcado' and new.item_versao_id is not null`.
  O PL/pgSQL não curto-circuita campo de registro: prepara a expressão
  inteira contra NEW, e `versoes_orcamento_itens` não tem
  `item_versao_id`. Erro `42703`, PostgREST 400.
- **Por que o teste da 099 não pegou:** marcar save numa linha que já
  existe é UPDATE, e esse ramo não tinha o problema. Só o INSERT com
  `em_save = true` caía.
- **Correção:** migration `20260925110001_save_marca_autor_insert_na_versao`
  — o IF virou dois IFs aninhados; o resto do corpo é idêntico.
- **Conferido pela tela** no TES-0001/26-05: interruptor ligado, item novo
  gravou com `em_save`, autor e data da marcação, planejado zerado e o
  planejado anterior guardado; a célula mostra "Save gerado". O item e o
  interruptor foram desfeitos depois.
- **Junto:** ligar o "Orçamento de save" agora abre a coluna Save na hora
  (decisão 107).

## ⚠️ Nota de 2026-09-28 — o projeto leva P, e o orçamento acompanha (decisão 114)

**No ar desde 28/09/2026:** migration `20260928200002` (destrutiva)
aplicada na hora combinada com a frente do Antonio, junto da
`20260928200001`, que troca o código dos jobs; código publicado logo depois
(`3305751`).

- **Formato novo:** `P` no lugar do primeiro zero, mesmo número.
  `AMB-0006/26` → `AMB-P006/26`, e o orçamento `AMB-0006/26-01` →
  `AMB-P006/26-01`. O formato de antes (`[SIGLA]-[SEQ_4]/[AA]`) passou a ser
  o do job (`AMB-1006/26`), e o projeto do financeiro leva `F`.
- **Os 16 projetos e 39 orçamentos existentes** trocam; o código de antes
  fica em `codigo_anterior`. O cabeçalho da página do projeto mostra
  "Código anterior", e a busca da lista de projetos acha pelos dois. O do
  orçamento fica só guardado.
- **Gerador:** `proximoCodigoDeProjeto` recebe a letra; o código antigo
  conta para o maior número, para um projeto criado no intervalo da troca
  não repetir número. Testes em `lib/codigos/projetos.test.ts`.
- **Importar:** as planilhas exportadas antes da troca voltam normalmente
  — o Importar acha os orçamentos pelos ids escondidos, não pelo código.

## ⚠️ Nota de 2026-09-28 — arquivar projeto: barra orçamento aprovado e job, libera o rascunho (decisão 116)

- **Regra nova:** o "Arquivar" do drawer "Editar projeto" recusa o projeto
  com orçamento `aprovado` ou `job_criado`, e com qualquer job que não
  seja o cancelado antes da abertura. Orçamento em andamento (rascunho, em
  revisão, enviado, recusado) deixou de barrar — antes era preciso
  cancelar todos.
- **Onde:** `arquivarProjeto` (`orcamentos/actions.ts`), duas contagens em
  `Promise.all`; `projeto-editor-drawer.tsx` troca o texto do diálogo e
  mostra a recusa dentro dele.
- **Conferido em 28/09/2026:** no TES-P001/26 o "Arquivar" recusa com a
  mensagem no diálogo e o projeto segue `ativo`. O caminho que arquiva não
  foi exercitado no navegador (gravaria num projeto real); as duas
  contagens foram rodadas no banco para os 18 projetos — 8 passam, 10
  barram.
- **Nenhuma migration.**

## ⚠️ Nota de 2026-09-28 (2) — o orçamento se arquiva, o arquivado é só leitura, e o status é do sistema (decisões 117 e 118)

- **Arquivar orçamento** (`arquivarOrcamento` / `reativarOrcamento` em
  `[projetoId]/actions.ts`):
  - o botão fica no rodapé do "Editar orçamento", como no projeto;
  - o Reativar fica no aviso do topo (`orcamentos/aviso-arquivado.tsx`,
    que serve ao projeto e ao orçamento);
  - colunas novas: `orcamentos.arquivado_em` e `arquivado_por`.
- **Onde o arquivado some:** agregada (`.is("arquivado_em", null)`), faixa
  (`itensDeOrcamentos`), Exportar do projeto, lista de projetos e home.
- **Lista do projeto** (`orcamentos-list.tsx`): filtro Ativos / Arquivados
  / Todos e selo "Arquivado".
- **Arquivado é só leitura:**
  - na página do orçamento, `arquivado` entra em `protegido`,
    `podeCriarVersao`, `readOnly` da planilha e `MetaVersao`;
  - somem `AprovacaoActions`, `FluxoAbertura` e o "Excluir versão"
    (`AcoesVersao.arquivado`);
  - no projeto arquivado, somem "Editar projeto", "Importar" e "Novo
    orçamento", e a agregada recebe `projetoArquivado`;
  - as actions de projeto, orçamento e importação recusam com mensagem
    própria, e o banco recusa por trás.
- **Status do orçamento só pelo sistema:**
  - o campo Status saiu do `OrcamentoForm`, do `orcamentoSchema` e do
    `extractInput`;
  - `ORCAMENTO_STATUS_EDITAVEIS` virou `ORCAMENTO_STATUS_MANUAIS_ANTIGOS`
    (os que o Reativar leva a rascunho).
- **Migrations:** `20260928400002` (arquivar + só leitura) e
  `20260928400003` (guarda do status). Conferidas antes de aplicar, numa
  transação desfeita.
- **Testado pela tela:**
  - TES-P001/26-03: arquivar, filtro, agregada, abas e reativar;
  - TES-P003/26: arquivar e reativar o projeto;
  - "Salvar alterações" sem o campo Status.


## ⚠️ Nota de 2026-09-29 — o código do orçamento sai das telas (decisão 121) e o "Editar projeto" vira pop-up

- **A coluna Código da lista do projeto** (`[projetoId]/orcamentos-list.tsx`)
  mostra o código do **job vivo** (`jobVivoDoOrcamento`, em
  `lib/calculos/funil.ts`, com teste em `funil.test.ts`). Sem job, ou só com
  job cancelado, mostra "—". O código abre o job e a linha abre o
  orçamento. `OrcamentoRow.job` é obrigatório, e `OrcamentoRow.codigo` saiu.
- **O código do orçamento saiu de:**
  - cabeçalho do orçamento;
  - abas da faixa: `ItemDaFaixa.codigo` virou `string | null`, é `null` nas
    abas de orçamento e segue com o código nas de job;
  - balão do Voltar;
  - título do "Editar orçamento";
  - pop-ups de aprovação e de envio, que agora recebem `orcamentoNome`;
  - visão agregada: cartão, Totais, modal de importação, 16 mensagens de
    `agregado/actions.ts` e o "código previsto" dos novos
    (`orcamentosExistentes` saiu);
  - exportações da versão e do projeto;
  - gaveta de importação.
- **Campo "Código" do `OrcamentoForm` saiu.** Sem ele, o `atualizarOrcamento`
  não mexe no código, porque só grava quando o campo vem preenchido. Na
  edição, o "Projeto" travado da criação ocupa o lugar dele, com
  `projetoNome` e `projetoCodigo` vindos do `OrcamentoEditorDrawer`.
- **`OrcamentoExportavel.codigo` e `OrigemBanco.codigo` saíram.** Ninguém
  os mostrava.
- **"Editar projeto" (`projeto-editor-drawer.tsx`)** agora é um
  `DialogContent` com `max-w-3xl`, a largura do cartão do Novo projeto. O
  Status e o Arquivar/Reativar vão no pé do formulário, na linha do
  Cancelar/Salvar, pela prop nova `ProjetoForm.rodapeEsquerda`. Abrir o
  pop-up zera o erro de um Arquivar recusado antes. O nome do arquivo ficou
  para não mexer nos imports.
- **Nenhuma migration.** O código segue em `orcamentos.codigo`, e a
  importação casa pelo `orc:<uuid>` oculto.

## ⚠️ Nota de 2026-09-29 (2) — o cliente do projeto só muda antes da aprovação, e os códigos acompanham (decisão 122)

- **Trava:** com orçamento aprovado ou com job (a régua do arquivar, agora
  em `projetoTemAprovacao`, em `orcamentos/actions.ts`), o campo Cliente do
  "Editar projeto" trava (`ProjetoForm.clienteTravado`, calculado na página
  do projeto). O servidor recusa, e o banco também, pelo gatilho
  `trg_projetos_b_guarda_cliente`.
- **Troca antes da aprovação:** `atualizarProjeto` chama a função interna
  `trocarClienteDoProjeto`, que:
  - gera o código com `gerarCodigoProjeto`, só quando a sigla muda;
  - chama a RPC `trocar_cliente_do_projeto`, que troca cliente, marca e
    código do projeto e o prefixo dos orçamentos numa transação só, **antes**
    do resto da gravação;
  - registra `projeto.codigo_trocado` e `orcamento.codigo_trocado`.
- **Orçamento arquivado:** `orcamentos_guarda_arquivado` passou a aceitar a
  troca só do código, para o arquivado acompanhar o projeto.
- **Migration:** `20260929300001`, aplicada e conferida:
  - gatilho no lugar;
  - RPC `security invoker`, com execução para `authenticated` e nada para
    `anon`;
  - guarda do arquivado com a exceção.
- **Testado pela tela** no TES-P003/26: TES para TET-P001/26 e de volta a
  TES-P003/26, com um orçamento arquivado junto. As três camadas da trava
  foram testadas no TES-P002/26. Ver a decisão 122, §5.

## ⚠️ Nota de 2026-09-29 (3) — Equipe para GP e produtor, número de projeto que não volta e o "Código anterior" fora do cabeçalho

- **Equipe (e toda lista de pessoas) para quem não é administrador:**
  - o sintoma: `listActiveMembers` lia `tenant_members` primeiro, e a RLS
    dela só mostra a própria linha para quem não é administrador. GP e
    produtor recebiam a lista com uma pessoa só, eles mesmos, e a produção
    relatou que não conseguia acrescentar nem tirar ninguém da Equipe;
  - a correção: a lista agora vem da função `membros_ativos_do_tenant`
    (migration `20260929300002`), que devolve id e nome dos membros ativos
    só para quem é membro do tenant. O papel de cada um continua só para o
    administrador;
  - vale para todas as listas que usam `listActiveMembers`: GPs, produtor,
    responsável da verba e as demais;
  - testado como o GP Teste Claude no TES-P003/26: a lista foi de 1 para
    86 pessoas, acrescentar e tirar o "Financeiro Teste" gravou certo, e a
    Equipe ficou como estava.
- **Número de projeto não volta a ser usado:** registro
  `codigos_de_projeto_usados` (migration `20260929300003`), que o gerador
  passa a ler. Na troca de cliente, o projeto recupera um número que já
  foi dele (`codigoQueOProjetoJaTeve`). Ver decisão 122, §6.
- **"Código anterior"** saiu do cabeçalho do projeto (produção e
  financeiro). A coluna e a busca ficam.

## ⚠️ Nota de 2026-09-29 (4) — o código antigo sai do sistema (decisão 126)

- **Busca da lista de projetos:** só pelo código atual.
  `projetos.codigo_anterior` e `orcamentos.codigo_anterior` foram
  esvaziados (migration `20260929700001`) e saíram do tipo `Projeto`. As
  colunas saíram do banco no mesmo dia (migration `20260929700002`).
- **Registro de números usados:** as 34 linhas no formato antigo
  (`AMB-0003/26`) passaram ao formato com "P", mesmo número e mesmo
  projeto. O gerador e o `codigoQueOProjetoJaTeve` só encontram esse
  formato agora.
- **Nome de arquivo com código antigo de orçamento:** no histórico de
  importação (5 linhas) e no nome da versão "Importada de
  interna-TES-0001_26-01-v3.xlsx", o código virou o nome do orçamento
  ("interna-Orcamento de Teste-v3.xlsx"), como a exportação nomeia o arquivo
  desde a decisão 121.
- **As 23 planilhas importadas** saíram do Storage (bucket
  `orcamento-importacoes`), por decisão do Tiago. As linhas de
  `orcamento_importacoes` ficam, e nenhuma tela as lê.

## ⚠️ Nota de 2026-09-29 (5) — job devolvido se corrige no orçamento (decisão 128)

- **Job devolvido pelo financeiro:** o "Editar" do orçamento e o planejado
  da versão aprovada abrem para correção, com o job vivo; o reenvio é o de
  sempre (057). O editor não mostra "Arquivar" nesse estado. O planejado
  abre só nas três colunas e nas linhas que já existem (`soPlanejado` em
  `ItensTable`), grava na versão e na cópia do job juntas
  (`editar_planejado_do_job_devolvido`) e fica na auditoria.
- **"Editar" recusa**, com o job devolvido, o que muda o valor do job ou o
  faturamento: serviço Interno, categoria que entra ou sai do internacional
  e entrada no mensal com período de vários meses. Para esses, "Cancelar
  aprovação".
- **"Cancelar envio à abertura" saiu da barra do job devolvido.** O
  "Cancelar aprovação" da versão (`cancelarAprovacaoDoJobDevolvido`) cancela
  o job, guarda o código (`jobs.codigo_reservado`) e cancela a aprovação. A
  faixa âmbar "Em correção" mostra o motivo até o novo envio, e o envio
  nasce preenchido do job cancelado e reaproveita o código
  (`reaproveitar_codigo_do_job_devolvido`); o cancelado vira "…-C1".
- **Reenvio:** nome e datas do formulário saem do orçamento (não do job),
  para a correção do "Editar" não ser desfeita.
- **Troca de planilha (todo orçamento):** sair do Fee/Always On junta os
  meses em vez de apagar; a confirmação mudou de texto e deixou de ser
  destrutiva.
- Testado no TES-P001/26 ("Orçamento de Teste": TES-1015/26 e
  TES-1015/26-C1; "Teste A" virou Influencer · Ativação com os meses
  juntos). Ver decisão 128, §8.

## ⚠️ Nota de 2026-09-29 (6) — a planilha importada é descartada depois da importação (decisão 129)

- **O XLSX não fica mais guardado.** Ele sobe para `<tenant>/envios/`, é
  lido e sai do Storage quando a importação grava; `orcamento_importacoes`
  segue registrando a importação, com `arquivo_path` nulo (migration
  `20260929700003`).
- **Por porta:**
  - importar na versão: descarta logo depois de gravar;
  - editor do projeto: descarta no fim do "Salvar", com o lote inteiro
    gravado;
  - planilha do projeto (041): não sobe mais.
- **Vazamentos fechados** (a decisão 110, §3, tinha deixado de fora): a
  tela do editor do projeto descarta o arquivo trocado, o do orçamento
  removido, o que sobra depois de salvar e tudo ao sair sem salvar; e cada
  envio novo apaga os envios do tenant com mais de um dia.
- `arquivarEnvio` saiu de `lib/importacao/envio.ts`; entrou
  `limparEnviosAntigos`.
- Testado no TES-P001/26 (modal fechado, substituir, nova versão, rascunho
  cancelado e salvo). Ficaram de dado de teste a v1/v2 do "Teste novo" e o
  "Teste 129 descarte". Ver decisão 129, §5.

## ⚠️ Nota de 2026-09-29 (7) — serviço Mídia, com Mídia On e Mídia Off (decisão 131)

- **Serviço novo: Mídia.** Categorias exclusivas dele (mecanismo da 078):
  Mídia On (planilha nacional) e Mídia Off. Nenhuma aparece em outro
  serviço, e o Interno não aceita nenhuma das duas.
- **Mídia Off é "em breve"** (`categorias_dominio.em_breve`): aparece no
  fim da lista da Categoria, travada, com o selo "Em breve" e o aviso
  abaixo do campo. A Categoria do Mídia começa em branco.
- **Cadastro de Categorias:** Mídia Off com status âmbar "Em breve" e linha
  travada; Mídia On é linha comum.
- **Agregada:** sai da lista só o serviço com categoria de planilha mensal
  (Fee, Always On); o Mídia pode ser criado por lá.
- **Correção junto:** o Select da Categoria remonta por serviço
  (`key={servicoId}`) — no editar, Mídia → Ativação → Mídia zerava a
  categoria.
- Migrations `20260929996001` (estrutura e travas, linhas inativas) e
  `20260929996002` (ativa). Dado de teste: "Teste Mídia On 131" no
  TES-P001/26. Ver decisão 131.

## ⚠️ Nota de 2026-09-30 — o projeto aceita mais de uma marca (decisão 133)

- **Campo Marcas.** No formulário do projeto (criar e editar), "Marca"
  virou "Marcas": seleção múltipla com chips, como Regionais, com o código
  ao lado do nome na lista. O "+" soma a marca nova às escolhidas.
- **A marca que o job leva:** com uma marca, é ela; com mais de uma, é a
  marca geral do cliente (`padrao`, PRD-01), esteja entre as escolhidas ou
  não. O formulário avisa embaixo do campo, e o modal de envio do job troca
  o apoio do campo Marca.
- **Banco:** `projeto_marcas` guarda as escolhidas (migration
  `20260930200001`); `projetos.produto_id` passou a ser a marca do job,
  gravada pela action via `marcaDoJob` (`lib/marcas-do-projeto.ts`). O
  envio para abertura, `jobs.produto` e a `vw_job_rentabilidade` não
  mudaram — nos relatórios, o job de projeto com várias marcas cai na
  marca geral.
- **Lista de projetos:** coluna Marca com a primeira e "+N"; o filtro acha
  o projeto por qualquer uma das marcas. **Cabeçalho do projeto:** todas.
- **Chave primária `id` em `projeto_marcas`, e não a composta** dos outros
  vínculos: com a composta, o PostgREST veria dois caminhos entre
  `projetos` e `cliente_produtos` e o embed `produto:cliente_produtos(...)`
  ficaria ambíguo em produção. Os três embeds ganharam `!produto_id`.
- Testado no TES-P001/26, inclusive com um envio real para abertura (job
  TES-1017/26 com a marca geral, cancelado em seguida). Ficaram de dado de
  teste as marcas "ZZ Marca 133 A" e "ZZ Marca 133 B" do cliente Teste,
  inativas. Ver decisão 133, §7.

## ⚠️ Nota de 2026-09-30 (2) — a conferência do envio mostra só o código do job

- No pop-up de confirmação do envio para abertura (e no "Ver dados do job",
  que é o mesmo pop-up em modo leitura), a linha **Projeto** passou a
  mostrar só o nome do projeto (antes, "nome · código"). O único código do
  pop-up é o do job, na linha **Código**. Pedido do Tiago; o mesmo vale
  para a conferência do financeiro.
- O formulário "Enviar job para abertura" seguiu com o campo travado
  "Código do projeto" até a nota (4) abaixo, que o tirou (decisão 135).

## ⚠️ Nota de 2026-09-30 (3) — regional só de folha: a AMBEV some da produção (decisão 134)

- A regional **AMBEV** (Agência California) é o centro de custo da equipe
  que o cliente AMBEV indica e reembolsa, contratada na nossa folha. Ela
  aparecia como opção no campo Regionais do "Novo projeto".
- **`regionais.disponivel_em_projetos`** (padrão `true`; só a AMBEV com
  `false`). Deixam de oferecê-la o formulário do projeto (novo e edição), o
  editor do job e os filtros dos relatórios de Rentabilidade e Faturamento.
  A action do projeto recusa, e o banco também:
  `ck_regional_disponivel_em_projetos` em `projetos`, `projeto_regionais`,
  `orcamentos` e `jobs`, só quando a regional muda.
- RH, folha e financeiro continuam vendo a AMBEV (11 alocações e 10 linhas
  da folha 09/2026). Não foi desativada por isso.
- Migration `20260930300001`. A trava foi testada no banco com as quatro
  tabelas num bloco desfeito, sem gravar nada. O formulário foi conferido
  no navegador.
- O modelo definitivo (conta dedicada como dimensão da alocação) é a
  etapa 2, em aberto. Ver decisão 134, §5.

## ⚠️ Nota de 2026-09-30 (4) — envio para abertura com GP e produtor editáveis e o Serviço (decisão 135)

- **Campos reorganizados** no formulário "Enviar job para abertura":
  Projeto · Código do job · Cliente / Nome do Job (duas colunas) · Marca /
  Serviço · Categoria · GP Responsável / Regional · Cidade · Produtor
  Responsável. O campo "Código do projeto" saiu. O resto não mudou.
- **Serviço** entrou travado, vindo do orçamento ("Cadastrado no
  orçamento.").
- **GP e produtor são editáveis e obrigatórios**, com as listas do editor
  do orçamento: responsáveis do projeto e usuários ativos. A troca vai
  para o job e para o orçamento, como nome, cidade, regional e datas. O
  servidor confere só o que mudou; quem já estava no orçamento passa.
- A trava "Complete o cadastro: GP/Produtor (no orçamento)" saiu; a da
  Marca ficou. A auditoria do envio e do reenvio registra os dois ids.
- Testado no TES-P001/26 com envio real trocando o produtor (TES-1018/26,
  cancelado em seguida). O "Orçamento de Teste" ficou com "Produtor
  Teste". Ver decisão 135, §6.

## ⚠️ Nota de 2026-10-01 — item com orçado zerado aprova (revisão da decisão 011)

- **"Aprovar versão" aceita item com R$ unitário orçado zerado.** Pedido do
  Tiago: são itens da casa, registrados e mostrados ao cliente sem
  cobrança. A mensagem "N itens com R$ unitário orçado zerado. Preencha o
  orçado de todos os itens antes de aprovar a versão." saiu da tela e do
  servidor.
- **Versão com todos os itens zerados continua sem aprovar** ("Nenhum item
  da planilha tem valor.").
- Código: `bloqueioAprovacaoVersao` perdeu `qtdItensOrcadoZerado`;
  `aprovarVersao` deixou de contar os zerados; a page e o `FluxoAbertura`
  deixaram de passar a contagem. Sem migration: o banco nunca teve essa
  trava, e o teto do orçado por PP já tinha saído em 02/09 (decisão 039).

## ⚠️ Nota de 2026-10-01 (2) — devolução com data e reenvio registrado (decisão 136, parte 2)

- O aviso "Abertura devolvida pelo financeiro" da versão mostra "Devolvido
  pelo Financeiro em …", sem o nome de quem devolveu (pedido do Tiago).
- O envio e o reenvio para abertura gravam quem enviou e quando
  (`jobs.enviado_abertura_por/em`). O reenvio **não apaga mais** a
  justificativa da devolução: o financeiro a vê na conferência do reenvio,
  ao lado de quem reenviou e do primeiro envio.
- Ver decisão 136, §3.1.

## ⚠️ Nota de 2026-10-03 — o freelancer vê só os projetos da Equipe (decisão 036)

- O freelancer lia todos os projetos e orçamentos das empresas dele
  (policies FOR ALL da 20260909000003 sem a cláusula do freelancer).
  Agora lê só os projetos em que está na Equipe — a mesma Equipe da tela:
  criador, GPs, produtores dos orçamentos e acréscimos manuais.
- Migrations `20261003200001` (Equipe em `is_freelancer_do_projeto`),
  `200002` (cláusula nas policies de projetos, orçamentos, jobs e PPs) e
  `200003` (`(select auth.uid())` nessas policies).
- `/orcamentos`: "Novo projeto" e "Criar projeto" só para quem tem
  `orcamentos.criar`; freelancer sem Equipe vê "Nenhum projeto na sua
  equipe".

## ⚠️ Nota de 2026-10-03 (2) — PPs canceladas pelo pop-up do cancelamento (decisão 143)

- "Cancelar aprovação" (job devolvido) e "Cancelar envio à abertura" (job
  esperando o financeiro) listam as PPs geradas que travam o cancelamento,
  com o botão "Cancelar as N PPs". Ele abre um "Tem certeza?" com os
  códigos; confirmado, as PPs se cancelam e o pop-up de baixo libera o
  próprio botão (dois passos, variante A). Antes era preciso ir à aba de
  PPs do job e cancelar uma a uma.
- A trava do servidor continua (057 §4). A action nova,
  `cancelarPPsQueTravamOEnvio`, recusa se a lista confirmada mudou e
  cancela cada PP por `cancelarPedidoCompra`, com as regras e a auditoria
  de sempre; o job ganha `job.pps_canceladas_no_cancelamento_do_envio`.
- Sem migration e sem permissão nova. Testado no "Orçamento de Teste"
  (TES-1020/26, TES-1021/26 e TES-1021/26-C1, todos cancelados no fim).
- Ver decisão 143.

## ⚠️ Nota de 2026-10-05 — a pergunta do planejado na importação não vem marcada (revisão da decisão 076)

- No "Importar planilha" da versão, **"Usar o planejado da planilha" vem
  primeiro** e "Manter o planejado da vN" depois, e **nenhuma vem
  marcada** — pedido do Tiago, para forçar os produtores a ler e escolher.
- Sem escolha: botão de gravar desabilitado e planejado, rentabilidade e %
  da lista de grupos em "—". O quadro continua igual, sem destaque e sem
  texto pedindo a leitura (recusados pelo Tiago na aprovação). Trocar de
  aba recomeça a escolha.
- Sem versão anterior, ou no Interno, a pergunta não aparece e nada muda.
- Código: `_importacao/resumo-da-aba.tsx` (ordem, `origemPlanejado` aceita
  `null`, `perguntaOPlanejado`) e `_importacao/importar-planilha-dialog.tsx`
  (estado começa `null`, `origemSugerida` removida, botão travado). Sem
  migration; a action não mudou.
- Ver decisão 076, "Revisão de 2026-10-05".

## ⚠️ Nota de 2026-10-05 (2) — faixa na página do projeto e o “+” de novo orçamento (decisão 106, §5)

- A página do projeto (`/orcamentos/[projetoId]`) ganhou a faixa do
  projeto. O chip do projeto aparece marcado, e o voltar solto passou para
  dentro dela, com o mesmo destino.
- A página do projeto não entra no grupo da faixa: o voltar de um
  orçamento continua levando a ela, como antes.
- Um “+” depois da última aba leva à página "Novo orçamento", como o botão
  vermelho do card, nas três telas com faixa em Orçamentos. Na agregada,
  ele não cria rascunho: sai para o formulário, e a faixa segura a saída
  se houver alteração por salvar.
- O “+” aparece só para quem tem `orcamentos.criar`, e não aparece no
  projeto arquivado.
- O trilho das abas não estica mais. Com muitas abas, o “+” fica entre
  elas e o "Todos".

## ⚠️ Nota de 2026-10-06 — a visão agregada não recria mais os orçamentos novos a cada salvamento

- **O que aconteceu.** Em 05/10/2026 a produtora criou 9 orçamentos no
  AMB-P017/26 pela agregada, salvando a cada um, sem recarregar a página.
  Depois do "Salvar alterações", o editor trocava o id das linhas novas
  pelo real, mas o orçamento novo continuava "novo" na tela (sem
  `origemBanco`). O salvamento seguinte o mandava de novo em
  `payload.novos`, e o servidor o criava outra vez. Nove salvamentos
  deram 45 rascunhos: 9 de verdade e 36 cópias idênticas. Na tela nada
  aparecia, porque o estado do editor não relê o `inicial` do servidor;
  só a faixa e a lista do projeto mostravam as cópias.
- **Correção na tela e no servidor.** `salvarOrcamentosDoProjeto` devolve
  os ids reais de cada orçamento criado (orçamento, versão, grupos e
  itens, na ordem do payload — `OrcamentoCriado`), e
  `salvarAlteracoesDoProjeto` os repassa em `novos`. O editor
  (`comoGravados`) troca os ids e dá ao orçamento a `origemBanco` da v1 em
  rascunho: daí em diante ele vai como editado. Vale também quando o
  salvamento para no meio: a falha devolve `ids` e `novos` do que já foi
  gravado, a tela marca isso como gravado e a próxima tentativa só refaz o
  que falhou (antes, os ids das linhas inseridas numa edição que falhou
  também se perdiam).
- **Trava no banco.** `orcamentos.chave_rascunho` (migration
  20261006600001), com índice único por tenant. O orçamento novo da
  agregada nasce na tela com um uuid (`crypto.randomUUID()`, no lugar do
  `novoId("orc")`), que vai no payload como `chave`. O mesmo rascunho não
  vira dois orçamentos: o segundo insert é recusado com "Este orçamento já
  foi gravado num salvamento anterior. Recarregue a página…", e payload sem
  chave é recusado com "a tela está desatualizada". Nulo nos orçamentos de
  antes e nos do "Novo orçamento".
- **Código do orçamento: maior + 1.** `gerarCodigoOrcamento` e o
  salvamento em lote usavam a contagem + 1. Com orçamento apagado no meio
  da sequência, o próximo código repetiria um que existe e o índice único
  recusaria todo salvamento. Agora é o maior número usado + 1
  (`proximaSequenciaOrcamento`, em `lib/codigos/orcamentos.ts`, com
  `orcamentos.test.ts`). Em 06/10/2026 a contagem batia com o maior número
  em todos os 113 orçamentos, então nada muda para o que já existe.
- **Testado** na agregada do TES-P001/26: "ZZ Teste duplicação A" salvo,
  depois "ZZ Teste duplicação B" criado e o item do A editado, sem
  recarregar, e salvo de novo — um A (-19, com o item editado) e um B
  (-20). Pelo console, reenviar o A como novo com a mesma chave e sem
  chave: as duas recusas, nada gravado. Salvamento que para no meio:
  "ZZ Teste falha parcial C" (válido) e "D" (item sem nome) salvos juntos —
  o C foi criado e virou gravado na tela, o D ficou "Novo" com a mensagem
  "O que veio antes foi salvo, mas o orçamento “ZZ Teste falha parcial D”
  não foi criado…", e o rodapé seguiu em "Alterações não salvas"; com o
  item nomeado, o segundo salvamento criou só o D (-22 e -23, um de cada).
  Os quatro ZZ ficaram no projeto de teste.
- **Limpeza do AMB-P017/26** (migration 20261006600002, pedida pelo Tiago
  em 06/10/2026 e aplicada depois de a correção estar publicada, por causa
  do código maior + 1). Saíram as 36 cópias; ficou o primeiro de cada um
  — o que nasceu com a importação da planilha —: -02 TRIAL, -04/-07/-11
  AFTER DIA 01/02/03, -16 VERBA, -22/-29 GS DIA 1/2, -37 LOGÍSTICA e -46
  INGRESSOS, além do -01 FRETE (aprovado). A migration só agia se cada
  cópia ainda fosse rascunho intocado, sem job, BV, save, realizado ou
  importação, e com conteúdo igual ao do original. A auditoria de criação
  ficou; a limpeza está em `orcamento.copias_apagadas`, com a lista.

## ⚠️ Nota de 2026-10-06 (2) — Mídia Off liberada, até a aprovação (decisão 147)

- **A Mídia Off saiu do "em breve"** (corrige a nota da decisão 131): a
  categoria passou ao modelo `midia_off` na migration `20261006500004`,
  aplicada depois do deploy de `78f7e04d`. Orçamento de Mídia Off pede o
  período da campanha, que vira os meses da planilha (sem a trava do
  trimestre, teto de 24 meses).
- **A planilha é outra**: por meio e por mês, com grade de inserções (TV e
  rádio) ou período (OOH, DOOH, portais), veículo por linha e a conta da
  mídia (veículo = % do negociado; honorários sobre o negociado ou o
  líquido). Ver decisão 147 para regras, travas e o que fica para a
  entrega do job.
- **Fora até o desenho**: exportar e importar planilha; "Enviar Job para
  Abertura" travado na tela e recusado no servidor. Na agregada, a Mídia
  Off é um card de consulta com "Editar na tela do orçamento".
- **Testado gravando** no `TES-P001/26-21 · ZZ Teste Mídia Off 147`
  (v1 substituída, v2 aprovada, sem job). O "Fornecedor Teste" virou
  veículo de TV Fechada (Salvador/BA) nesse teste.

## ⚠️ Nota de 2026-10-06 (3) — a visão agregada salva cada alteração na hora (decisão 148)

- **Sem "Salvar alterações".** Célula, item, grupo, importação, parâmetros
  e BV gravam na hora, pelas actions da tela da versão. O orçamento novo
  nasce gravado, com a v1, ao confirmar o formulário
  (`criarOrcamentoDaAgregada`, com a chave em `chave_rascunho`). O
  salvamento em lote saiu do código. Isso corrige a nota (1) acima: o
  lote que recriava os orçamentos não existe mais.
- **O topo mostra o estado** ("Salvando…", "Tudo salvo · HH:MM", "Não
  salvou — a alteração foi desfeita"). Recusada, a alteração volta na
  tela com o motivo.
- **Armadilha da transição**: a planilha chama o adaptador dentro de um
  `startTransition`; o editor espera um tique (`foraDaTransicao`) antes de
  mexer no estado. Sem isso, nomear a linha em branco punha a tela em laço
  e a descrição não chegava aos totais. Ver decisão 148.
- **Aba aberta antes do deploy** fica com a tela antiga, que ainda tem o
  "Salvar alterações" e chama actions que não existem mais: recarregar.
- **Próxima entrega**: excluir orçamento completamente vazio (lixeira no
  card da agregada e "Excluir" no "Editar orçamento"). Ver decisão 148.

## ⚠️ Nota de 2026-10-06 (4) — o envio para abertura muda pelo tipo de job (decisão 149)

- **Fee e Always On** (categoria de modelo mensal, inclusive o Interno ·
  Always On): Data Evento travada, "Não se aplica"; no lugar da data única,
  "Datas previstas para recebimento", uma por mês do trimestre, cada mês
  numa coluna com o faturamento dele. A data do primeiro mês sugere a dos
  meses seguintes que estiverem vazios; mês preenchido nunca muda, e mês do
  meio não mexe em nenhum outro (`lib/calculos/recebimento-por-mes.ts`).
- **Serviço Interno**: "Sem recebimento — Serviço Interno não tem
  recebimento.", pelo serviço e não só pelo faturamento zero.
- **Banco**: coluna nova `jobs.recebimento_previsto_por_mes` (migration
  `20261006700001`); no mensal, `data_prevista_faturamento` recebe a do
  primeiro mês e `data_evento` fica nula. O servidor exige a data de cada
  mês com faturamento e a Data Evento fora do mensal.
- **Fica com o formulário nacional**: orçamento de serviço Always On com
  categoria nacional (4 no banco, do SEBRAE e da Universal) — tratar a
  categoria deles é a próxima conversa.
- Testado gravando no `TES-P001/26 · Teste demonstração` (TES-1022/26,
  enviado e depois cancelado pelo "Cancelar envio à abertura"). Ver
  decisão 149.

## ⚠️ Nota de 2026-10-07 — lista de Projetos & Orçamentos em grade fixa, com teto de duas linhas (decisão 036)

- Em "Todos", o GP Responsável sem quebra alargava a tabela, e Abertos e
  Status sumiam pela borda da caixa. Cliente e Marca quebravam em até
  quatro linhas, e o código partia no hífen. Mesma correção da lista de
  Jobs (nota de 05/10/2026 da decisão 036).
- **Grade fixa** (`table-fixed` + `colgroup` em `ColunasDaLista`). O Nome
  fica com ~290 px, e a largura mínima é 1500 px; abaixo disso a tabela
  rola dentro da caixa (`overflow-x-auto`).
- Nome, Cliente, Marca e GP Responsável quebram **até duas linhas**. O
  resto vira "…", com o texto inteiro ao passar o mouse.
- Código e Início não quebram. Nenhuma coluna saiu.
- Status com 120 px (cabe "Arquivado") e as colunas do funil com `px-2`
  (cabe "ORÇAMENTOS" sem tirar largura do Nome).
- Conferido logado em 1838 px: "Meus" e "Todos" sem rolagem horizontal,
  com as 12 colunas, e nenhuma linha com mais de duas linhas. Números e
  larguras na nota de 07/10/2026 da decisão 036.

## ⚠️ Nota de 2026-10-07 (2) — a importação de planilha confere a permissão no servidor

- **Antes**, as Server Actions da importação só pediam login. Elas gravam
  com a chave de serviço (versão, grupos, itens, `orcamento_importacoes`)
  ou pelo cliente comum, e a RLS de `versoes_orcamento`, grupos e itens só
  confere se a pessoa é do tenant. Na prática, Financeiro e freelancer
  criavam versão chamando a action pelo console, mesmo sem ver o botão.
- **Agora** cada action confere o papel logo no início, com
  `checarPermissao`. Quem não tem a permissão recebe "Você não tem
  permissão para essa ação.", e a tentativa fica em `acao_negada`:

  | Action | Arquivo | Permissão |
  |---|---|---|
  | `confirmarImportacao` (versão nova) | `versoes/importar-actions.ts` | `orcamentos.criar`, a do `criarVersao` |
  | `previewImportacao` | idem | `orcamentos.criar`; `orcamentos.editar` quando sobrescreve (`versao_id`) |
  | `sobrescreverVersaoComPlanilha` | idem | `orcamentos.editar` (decisão 148) |
  | `previewImportacaoProjeto` e `confirmarImportacaoProjeto` | `_selecao/importar-actions.ts` | `orcamentos.criar` |
  | `lerPlanilhaDoRascunho` e `carregarAbaNoRascunho` | `_rascunho/actions.ts` | `orcamentos.editar`, a do editor da agregada |

- **As leituras também pedem a permissão.** A prévia e as duas do rascunho
  não gravam, mas são a primeira etapa da gravação: quem não pode importar
  ouve o "não" antes de ver a prévia. Proteger o arquivo não é o papel
  delas: a policy do bucket `orcamento-importacoes` deixa qualquer pessoa
  do tenant subir e ler na pasta de envios. A trava é o que impede o
  arquivo de virar versão.
- **Para quem importa, nada muda.** Hoje `orcamentos.criar` e
  `orcamentos.editar` valem para os mesmos papéis: administrador, GP e
  produtor. Pela auditoria, só administrador e produtor já tinham
  importado.
- **Fica de fora:** `_importacao/envio-actions.ts` (reservar o caminho e
  descartar o arquivo, só no Storage) e o botão "Importar" da página do
  projeto e da agregada. Esse botão aparece para Financeiro e freelancer,
  e agora termina na recusa.
- **Testado** no dev do worktree. Como administrador: a v2 do
  `TES-P001/26-17` foi importada pelo "+" → "Importar planilha (.xlsx)"
  (apagada depois), e a planilha do projeto reimportada sem alteração
  respondeu "nada a importar". Como `claude.freelancer.teste`: as 8
  actions, chamadas direto pelo transporte do Server Action, devolveram a
  recusa, com 8 `acao_negada` e nada gravado.

## ⚠️ Nota de 2026-10-07 (3) — Cadastro de Veículos e os meios pelo uso (decisão 150)

- **Cadastros › Veículos** (`/cadastros/veiculos`): card entre Fornecedores e
  Cidades, lista com busca, filtro por meio, "Usado em", selo "Sem
  pagamento" e Inativar (= inativar o fornecedor). Novo e editar usam o
  formulário do fornecedor na variante "veiculo" (pagamento opcional);
  CNPJ de fornecedor existente → "Usar este cadastro" só o marca.
- **O veículo não tem mais meio nem praça no cadastro** (corrige a nota da
  147): os meios vêm das linhas em que ele foi escolhido
  (`vw_veiculos_meios_usados`), e a célula Veículo da planilha agrupa "Já
  usados em {meio}" / "Outros veículos". O pop-up rápido ficou sem o bloco
  de meios e praça e sem a nota do regime tributário.
- **Fornecedores** ganhou o selo "Veículo" (leva ao cadastro do veículo).
- Migration `20261007500001`: sai a trava `veiculos_midia_com_meio`; as
  colunas `meios` e `praca` ficam sem uso (apagar = destrutivo, pedir).
- **Rodapé do formulário do fornecedor** (página e pop-ups, inclusive o
  "Novo fornecedor" da PP): quando a mensagem é longa ("Pronto para criar.
  Pagamento, endereço e observações podem ser completados depois."), a
  linha quebra e os botões desciam para a esquerda. Agora ficam sempre à
  direita (`ml-auto` no grupo dos botões). Achado no teste da criação, a
  pedido do Tiago.

## ⚠️ Nota de 2026-10-07 (4) — a chave "Orçamento de save" confere a permissão no servidor

- **Antes**, `definirSavePorPadrao` (`versoes/[versaoId]/save-actions.ts`)
  só pedia login. A RLS de `versoes_orcamento` (`versoes_update`) só exige
  ser do tenant (e, para o freelancer, ser da Equipe): o Financeiro ligava
  e desligava a chave chamando a action pelo console, sem ver o botão.
- **Agora** a action confere `orcamentos.editar` logo depois do
  `requireSession()`, a mesma permissão que mostra o botão na planilha da
  versão e na mensal. Quem não tem recebe "Você não tem permissão para
  essa ação.", e a tentativa fica em `acao_negada` com o `versao_id`.
- **Por que `editar` e não `marcar_em_save`:** as duas leituras foram
  levadas ao Tiago, e ele escolheu manter o produtor na chave, como a tela
  já permitia. Com a chave ligada, a linha nova que o produtor cria nasce
  em save em nome dele. Registrado na decisão 028 §10. As duas outras
  actions do arquivo seguem em `orcamentos.marcar_em_save` (nota de
  24/09).
- **Para quem usa, nada muda:** administrador, GP e produtor continuam
  ligando a chave. Pela auditoria, 3 produtores a ligaram e desligaram
  9 vezes entre 01 e 05/10, sempre de volta a desligada, e nenhuma linha em
  save foi marcada por produtor.
- **Testado** no dev do worktree. Como `claude.freelancer.teste`, pelo
  transporte do Server Action na versão v1 do `TES-P001/26-25`: antes da
  trava a action seguia e só parava na RLS ("Versão não encontrada.");
  depois, a recusa da permissão, com 1 `acao_negada` e a versão intocada.
  Como administrador, a chave ligou e desligou pela tela, com os dois
  eventos `save.orcamento.*`.

## ⚠️ Nota de 2026-10-07 (5) — "Importar" só para quem importa, e orçamento aprovado fora da importação do projeto (revisão da decisão 041)

- **O botão "Importar" da planilha do projeto** (página do projeto e
  visão agregada) só aparece com o projeto ativo e com
  `orcamentos.criar`, a permissão que a importação confere no servidor
  (nota 2 de hoje). Financeiro e freelancer não o veem mais. Na agregada
  o botão aparecia até em projeto arquivado; agora segue a mesma regra da
  página do projeto.
- **Orçamento aprovado não recebe versão pela importação do projeto**
  (Tiago, 07/10/2026; revisão da decisão 041). A prévia o mostra como
  "não entra", com o motivo "Orçamento aprovado não recebe versão pela
  importação. Para alterá-lo, cancele a aprovação na tela do orçamento e
  importe de novo." Saíram do drawer o aviso amarelo, o selo "Aprovação
  desfeita" e a marca "aprovação desfeita" na linha. Da action saíram o
  passo que chamava `cancelarAprovacaoVersao` e o
  `aprovacao_desfeita` da auditoria. Antes, o produtor via "aprovação
  desfeita" na prévia e batia num erro no meio da gravação, porque
  desfazer a aprovação pede `orcamentos.aprovar`.
- **Testado no dev do worktree.** Como administrador, o "Importar" aparece
  nas duas telas. A planilha com o `TES-P001/26-01` (aprovado) e o `-17`
  voltou com o `-01` como "não entra" e o botão "Criar 0 versões"; a
  gravação direta respondeu "nada a importar", e o `-01` seguiu aprovado
  com as mesmas 4 versões. Como Financeiro (o `claude.gp.teste` trocado
  de papel e devolvido a Gerente de Projeto no fim, com autorização do
  Tiago), o "Importar" não aparece em nenhuma das duas telas, e a action
  recusa com "Você não tem permissão para essa ação.". Não há projeto
  arquivado no banco, então esse caso foi conferido só pelo código.

## ⚠️ Nota de 2026-10-07 (6) — a pasta de envios da importação só para o dono, e a agregada em consulta para quem não edita

- **A pasta de envios** (`orcamento-importacoes/<tenant>/envios/`, onde o
  navegador sobe a planilha antes da importação) deixava qualquer pessoa
  logada do tenant ler e subir arquivos, inclusive o freelancer e o
  financeiro, e alcançar a planilha que outra pessoa estava importando ou
  que ficou esquecida. Em 07/10 havia lá um arquivo de 05/10, esquecido.
  Pela migration `20261007800001` (aplicada em 07/10):
  - **ler e apagar**: só quem subiu o arquivo (o servidor lê com a chave
    de serviço e não depende disso);
  - **subir**: só administrador, GP e produtor, e só na pasta `envios` do
    tenant.
- **Teto e tipo no próprio bucket**: 10 MB e só `.xlsx`/`.xlsm`
  (migration `20261007800002`). Ela é aplicada **depois do deploy** deste
  código: o navegador passou a mandar o tipo pela extensão do arquivo
  (`enviar-planilha.ts`), porque o tipo informado pelo sistema operacional
  pode vir vazio.
- **Actions da pasta** (`_importacao/envio-actions.ts`):
  `prepararEnvioPlanilha` pede `orcamentos.criar` ou `orcamentos.editar`.
  `descartarEnvioPlanilha` apaga com a sessão de quem pediu, e não com a
  chave de serviço, então só apaga o próprio arquivo.
- **Agregada em consulta para quem não tem `orcamentos.editar`**
  (financeiro, freelancer): todo card leva o bloqueio "Seu papel não edita
  orçamentos: aqui é só consulta." e somem "Novo item", "Novo grupo",
  "Criar orçamento de job", "Importar" e o status da gravação. O texto do
  topo diz que a visão é só para consulta. As actions já recusavam; a tela
  é que enganava.
- **Testado.** No banco, a sessão simulada do freelancer listava 1 arquivo
  antes e 0 depois, e a gravação dele na pasta é recusada pela policy;
  quem subiu o arquivo continua vendo o próprio. No navegador, como
  administrador: um `.xlsx` sem tipo subiu e virou prévia, o "Cancelar"
  apagou o arquivo (pasta vazia), e a agregada segue editável. Como
  Financeiro (o `claude.gp.teste` com o papel trocado e devolvido, com
  autorização do Tiago): agregada só em consulta, com os 24 cards
  bloqueados e o motivo no card aberto, e `prepararEnvioPlanilha` recusado.

## ⚠️ Nota de 2026-10-07 (7) — o save do orçamento inteiro (decisão 154)

- **A chave "Orçamento de save" saiu.** No lugar dela, ao lado do
  "Exibir", fica o botão **Save** (opção 1 do protótipo
  https://claude.ai/artifact/2fyxzYA64SdGuLcRVDiS8b), com três itens:
  "Gerar save em todas as linhas", "Consumir o saldo de um job…" (ligado,
  "Trocar o job do saldo…") e "Retirar todos os saves". O rótulo do botão
  diz o modo ligado, e uma faixa sobre a planilha mostra os números — no
  consumo, o saldo do job, o que o orçamento usa e o restante.
- **Gerar** marca todas as linhas, inclusive as que já existiam (antes a
  chave só marcava a nova), zera o planejado (que volta ao retirar) e faz
  a linha nova nascer em save. **Consumir** faz cada linha consumir o
  próprio orçado do saldo de UM job; o orçamento maior que o saldo não
  grava nada, e com o consumo ligado o valor que passaria do saldo não
  grava ("Passa do saldo do …: restam R$ …").
- **Os dois modos se excluem.** Ligar um deles com linha de save de outro
  tipo é recusado, com o motivo e a lista das linhas; a linha que já
  consome do mesmo job é absorvida. Com um modo ligado, o pop-up de save
  da linha não abre (aviso no lugar), e o save da linha recusa também no
  servidor.
- **Permissão:** a da chave (nota (4) acima), `orcamentos.editar`, com o
  produtor incluído — confirmado pelo Tiago para o modo novo.
  `definirSavePorPadrao` deu lugar a `gerarSaveNoOrcamentoInteiro`,
  `consumirSaldoNoOrcamentoInteiro` e `retirarTodosOsSaves`, que levam o
  mesmo gate e chamam `versao_save_*_tudo` no banco.
- **No banco** (migrations `20261007900001` e `…900002`):
  `versoes_orcamento.save_consumo_job_id` (FK para `jobs`, que não deixa
  embed ambíguo: todos os embeds `jobs` → `versoes_orcamento` já usam a
  chave explícita), as três funções e dois gatilhos em
  `versoes_orcamento_itens`.
- **Efeitos fora do botão:** gravar célula, linha nova e "Copiar itens de
  outro mês" passam a mostrar as frases do save em vez da mensagem
  genérica; o "Importar planilha" por cima de uma versão que consome
  confere o saldo antes de apagar as linhas; a planilha mensal conta a
  versão inteira.
- **O que não muda:** cada linha continua sendo um pedido ao financeiro
  (099). O "Aprovar todos" é a entrega seguinte, em outra frente.
- **Testado** no banco (simulação desfeita, no "Teste X" v2) e no
  navegador, como administrador, no orçamento "ZZ Teste 154 save inteiro"
  (TES-P001/26), que ficou sem save no fim. O registro completo está na
  decisão 154.

## ⚠️ Nota de 2026-10-07 (8) — o envio mostra o consumo de save, e o save é aprovado na abertura (decisão 155)

- **"Enviar job para abertura" e a confirmação:**
  - ganharam a linha "Consumo de save", com o valor e os jobs de onde vem o saldo (props `totalConsumidoEmSave` e `origensDoConsumo` no `FluxoAbertura` e nos dois pop-ups, mais `FechamentoDaCopia.totalConsumidoEmSave` no job devolvido);
  - o job pago inteiro por save deixa de chegar com "Faturamento previsto R$ 0,00" sem explicação;
  - o texto do "Total gerado em save" passou a "Fica disponível para outros jobs quando o financeiro abrir o job.".
- **Pop-up de save da linha, no job ainda não aberto:** "O financeiro aprova junto com a abertura do job.".
- **O resto da decisão** (as caixas na abertura e os pedidos aprovados no "abrir") está no `HANDOFF_FINANCEIRO`, nota de 2026-10-07 (3).

## ⚠️ Nota de 2026-10-07 (9) — Mídia Off: versão nova de orçamento aprovado edita (revisão da 147)

- **Antes:** a planilha de Mídia Off recusava no servidor qualquer linha de
  orçamento aprovado, mas a tela deixava editar a versão nova (rascunho)
  criada depois da aprovação. Toda gravação voltava "Orçamento aprovado,
  com job ou cancelado não aceita alteração nas linhas.". Achado no teste
  da decisão 150, na v3 do `TES-P001/26-21`.
- **Agora** (Tiago, opção "a"): igual às outras planilhas e à decisão 023
  §7. A versão nova de orçamento aprovado edita; travam a versão aprovada
  ou cancelada e o orçamento com job ou cancelado, na action
  (`midia/actions.ts`) e na tela (`readOnly` da `PlanilhaMidiaOff`).
- **O aviso de estado protegido** do orçamento aprovado deixou de dizer
  que versões novas estão bloqueadas: "Os dados do orçamento e a versão
  aprovada ficaram bloqueados. Uma versão nova ainda pode ser criada e
  editada; para aprová-la, cancele antes a aprovação atual." (com job, ou
  para quem não edita, o texto antigo continua).
- Conferido no navegador: na v3, o "Usar este cadastro" do pop-up gravou o
  veículo na linha, e o veículo subiu para "Já usados em TV Fechada";
  linha devolvida ao Fornecedor Teste e veículo de teste inativado depois.
  A v2 aprovada segue só leitura.

## ⚠️ Nota de 2026-10-07 — serviço × categoria fora da regra não aprova (revisão da decisão 149)

- A versão só aprova com o par serviço × categoria do orçamento dentro da
  regra da 078. Tela (barra de aprovação com o motivo e o botão travado),
  action `aprovarVersao` e banco (gatilho
  `trg_versao_aprova_com_servico_e_categoria_coerentes`, migration
  `20261007970001`) recusam com a mesma frase.
- Afeta os 4 orçamentos de antes da 078 com serviço Always On e categoria
  Conteúdo ou Extra. A aprovação do **SEBRAE NOSSO CANTO | ANCINE
  MANIFESTO** foi cancelada em 07/10/2026 a pedido do Tiago (voltou a "Em
  revisão"); HITLAB, ANCINE HEROS e Raízes do Futuro não mudaram. Para
  aprovar, troca-se a categoria ou o serviço no "Editar". Ver decisão 149.

## ⚠️ Nota de 2026-10-07 — orçamento completamente vazio se exclui, e código de orçamento não volta (decisão 148, entrega 2)

- **Excluir**: só o orçamento em rascunho, nunca aprovado, sem job e sem
  item em nenhuma versão, e só para quem tem `orcamentos.criar`. Pela
  lixeira do card da agregada (aparece e some conforme os itens, sem
  recarregar) ou pelo "Excluir" do "Editar orçamento". A função do banco
  `excluir_orcamento_vazio` confere tudo, apaga e audita
  (`orcamento.excluido`) na mesma transação.
- **Não abra DELETE em `orcamentos`** para resolver outra coisa: o
  `authenticated` não tem, de propósito. A exclusão passa pela função, que
  roda como dona e confere a RLS ela mesma.
- **Código não volta**: `codigos_de_orcamento_usados` guarda todo código já
  usado, e `gerarCodigoOrcamento` o considera. Quem gerar código de
  orçamento por outro caminho tem que consultar esse registro também.
- **Voltar**: página que deixa de existir sai do rastro por
  `esquecerPagina` (`components/voltar/estado.ts`).
- Teste no TES-P001/26: `-28`, `-29` e `-30` criados e excluídos (os três
  códigos ficam guardados). Ver decisão 148.

## ⚠️ Nota de 2026-10-08 — planilha de um mês só no Fee e no Always On, e mês a mais fica de fora (decisão 158)

- **Aba sem título de mês** no "Importar planilha" da versão de Fee ou
  Always On: lida como um mês. Com vários meses, a pergunta "Meses" no
  resumo — "Repetir em outubro, novembro e dezembro" ou "Só em outubro"
  (os outros ficam vazios e seguram a aprovação). Nada vem marcado; até a
  escolha, a tabela mostra "Grupos da aba · um mês", a pergunta do
  planejado espera e o botão fica travado. Com um mês só, entra direto,
  com aviso. O servidor recusa gravar sem a escolha.
- **Mês a mais na planilha fica de fora com aviso** ("O bloco … ficou de
  fora: o orçamento não tem novembro.") em vez de recusar. Mês do orçamento
  sem bloco continua recusando. A importação do projeto não mudou.
- **"Usar o planejado da planilha" vem marcado** em toda importação
  (revisão da 076; de 05/10 a 08/10 nada vinha marcado).
- Caso que motivou: UNM-P001/26-01 (a GP digitou outubro à mão; o job já
  existe e a versão não aceita mais importação).
- Teste no **TES-P001/26-33 · ZZ Teste 158 planilha de um mês** (Always On,
  outubro a dezembro, v1 com os 36 itens do arquivo original da GP
  importados com "Repetir"). Ver a 158.

## ⚠️ Nota de 2026-10-08 (2) — modal de importação em janela estreita

- Abaixo de 1440 px de janela, o passo "Conferir" do modal de importação
  põe a tabela de abas em cima do resumo, e o modal rola como um todo. Lado
  a lado, as tabelas não cabiam: em 1024 px as colunas "Aba" e "Grupos"
  ficavam com largura zero, e até 1366 px o título "Grupos que serão
  criados" invadia a coluna "Itens". A partir de 1440 px nada muda.
- O título da tabela de grupos agora corta com reticências em vez de
  invadir a coluna vizinha.
- Conferido no navegador, medindo as colunas em 1024, 1280, 1439, 1440 e
  1838 px, no TES-P001/26-33 (o modal fechado sem gravar).

## ⚠️ Nota de 2026-10-08 (3) — o % de honorários lido da fórmula, e o aviso no sobrescrever (revisão da decisão 158)

- O "Importar planilha" lê o % de honorários de dentro da fórmula da linha
  HONORÁRIOS (`=(I350+I352)*13%`), bloco a bloco no mensal, e o aviso usa o
  dos meses que entram. Meses com percentuais diferentes avisam.
- No sobrescrever, o aviso compara a planilha com os honorários da própria
  versão (que a importação mantém), e não mais com o cadastro do cliente.
- Diagnóstico que motivou: a aba SUL da Ânima fecha com 13%, e o cadastro da
  ANIMA HOLDING está com 12%. Na planilha nova da GP, "Social Media
  Unicuritiba" tem QT 0 com TT digitado (R$ 7.000,00/mês) — o ERP usa
  R$ × QT × D/M. Afeta o ANI-P008/26-01 (em revisão): QT 0 nos três meses.

## ⚠️ Nota de 2026-10-08 (4) — aviso do TT que não bate com R$ × QT × D/M (revisão da decisão 158)

- A importação avisa a linha cujo TT (orçado ou planejado) difere de
  R$ × QT × D/M — o TT digitado à mão, como a Unicuritiba da aba SUL. A
  linha continua entrando com a conta.
- Avisos de linha de meses que ficam de fora da versão não aparecem mais
  na conferência.


## ⚠️ Nota de 2026-10-09 — Orçamento do job cancelado depois da abertura aparece como "Cancelado" (decisão 163)

- Na página do orçamento, quando ele está em `job_criado`, não tem job
  vivo e tem um job cancelado **depois** da abertura, o selo, o "Bloqueado
  em…", o aviso de estado protegido e o motivo de não aceitar versão nova
  dizem "Cancelado". O status gravado continua `job_criado`. A lista do
  projeto e a agregada já diziam "Cancelado" pelo funil.
- A barra da versão deixa de oferecer "Cancelar aprovação" e "Enviar Job
  para Abertura" nesse orçamento, como no arquivado. O servidor já
  recusava os dois.
- Caso único em 09/10/2026: ANI-P005/26-01 (job ANI-1004/26). O
  ANI-P005/26-02, com o job vivo ANI-1012/26, continua "Job criado" com
  "Ver job ANI-1012/26".

## ⚠️ Nota de 2026-10-10 — Filtro e ordem pelo título da coluna na lista de Projetos & Orçamentos (decisão 165)

- **A regra** está na decisão 165: o título da coluna filtra e ordena (o
  cartão da aba PPs), os filtros de cima continuam e valem antes, a lista
  guarda a intenção ("só estes" × "todos menos estes", inclusive o grupo
  inteiro da árvore), e filtros e ordem ficam na aba do navegador, por tela.
  A conta mora em `lib/calculos/filtro-de-coluna.ts` (12 testes:
  `node --import tsx --test lib/calculos/filtro-de-coluna.test.ts`); o
  gancho é `useFiltrosDeColuna` em `components/ui/filtro-de-coluna.tsx`.
- **Na lista:** os 12 títulos filtram. Marca, Regional e GP têm vários
  valores por projeto: o projeto aparece se ALGUM estiver marcado. Início é
  árvore mês ▸ dia. As quatro colunas do funil passaram de 112/104/88/88 px
  para 128/116/104/96 px, para o título com o funil caber; o Nome fica com
  ~240 px. Os Selects de Cliente, Marca, Regional, Ano e Status ficam.
- **Conferido no navegador (servidor do worktree, logado como
  administrador):** desmarcar AMBEV na Marca deixou 52 de 56 projetos; a
  Ages, segunda marca de um projeto da Ânima, não tirou o projeto. Depois de
  recarregar, o funil da Marca voltou ligado.

## ⚠️ Nota de 2026-10-13 — Produtor Responsável só com o papel Produtor, e GP e Produtor com busca (decisão 168)

- **A regra** está na decisão 168. O campo listava os 97 membros ativos; agora
  lista os 31 com o papel Produtor (`produtores_ativos_do_tenant`, migration
  `20261013600001`). Vale no Novo orçamento, no editor, no "Criar orçamento
  de job" da agregada e no envio para abertura.
- **Quem já está gravado fica:** a página do orçamento acrescenta o produtor
  gravado à lista do editor (antes só o envio fazia isso), e o servidor só
  confere o papel quando o produtor muda.
- **GP e Produtor viraram `Combobox`** (busca sem acento, lista com no mínimo
  280px). Nos orçamentos antigos com GP, freelancer ou administrador como
  produtor nada muda até alguém trocar o nome.
- **Conferido no navegador (logado como administrador, projetos TES):** a
  lista do Novo orçamento trouxe os mesmos 31 nomes do banco; a busca sem
  acento achou o nome acentuado; o editor do TES-P001/26-33 abriu com o
  administrador gravado como produtor e 32 nomes, e salvou sem mudança; a
  ação chamada pelo console com o GP Teste Claude como produtor foi recusada,
  sem gravar; o envio para abertura do TES-P001/26-08 filtrou pela busca
  (fechado sem enviar); a agregada do TES-P001/26 listou 31.

## ⚠️ Nota de 2026-10-13 (2) — "Enviar Job para Abertura" liberado na Mídia Off (decisão 167)

- O botão e a action (`enviarJobParaAbertura`) aceitam a Mídia Off. O
  formulário trava início e fim no período da campanha, mostra a Data
  Evento "Não se aplica" e pede uma data de recebimento por mês com
  faturamento, com o faturamento do mês pela conta da mídia
  (`faturamentoPorMes(..., midia)`). O limite de meses do recebimento
  passou de 3 para 24 (`lib/validations/abertura-job.ts`).
- O fechamento do envio (faturamento previsto e valor do job) é o da mídia,
  e o reenvio do job devolvido também (`lib/data/espelhos-do-job.ts`).
- Testado no `TES-P001/26-21 · ZZ Teste Mídia Off 147` (virou TES-1026/26)
  e no `TES-P001/26-34 · ZZ Teste Mídia Off 167 encerra` (TES-1027/26).

## ⚠️ Nota de 2026-10-13 — "Job cancelado" com rastro, e o banner do job já aberto (decisão 169)

- **Orçamento cujo job foi cancelado depois da abertura:** o selo e os
  avisos de estado dizem "Job cancelado", e a versão que gerou o job mostra a
  faixa `FaixaJobCancelado` (`rastro-do-cancelamento.tsx`): motivo da
  produção, observação do financeiro, histórico dos pedidos (aberto,
  solicitado, retirado, recusado, aprovado, PPs canceladas) e o que saiu do
  fluxo de caixa.
- **Lista de orçamentos do projeto:** "Job Cancelado" e o código do job
  riscado na coluna Código (`OrcamentoRow.jobCanceladoCodigo`).
- **Defeito corrigido (existia desde 31/07):** com o job já aberto pelo
  financeiro, o banner da versão dizia "Aguardando abertura pelo financeiro"
  e a barra oferecia "Cancelar envio à abertura". Agora diz "Job aberto pelo
  financeiro" (ou encerrado, ou finalizado) e "Acompanhe pelo módulo de
  Jobs"; o "Cancelar envio" só aparece antes da abertura
  (`fluxo-abertura.tsx`, `jobPassouDaAbertura`).

## ⚠️ Nota de 2026-10-13 (2) — GP e produtor fora do papel nos jobs abertos: mapa e primeira correção

- **Mapa (só leitura, 13/10/2026):** dos 50 jobs reais vivos (fora
  cancelados e o projeto de teste), 27 tinham GP ou produtor fora do papel:
  12 com o GP como produtor do próprio job, 11 com uma administradora como
  produtora, 3 com uma freelancer como produtora e 1 com uma produtora como
  GP (AMB-1008/26). Mais 2 com o usuário de teste "GP Teste" como GP
  (AMB-1003/26 e AMB-1007/26), que a conferência por papel não pegou porque
  ele tem o papel GP.
- **Corrigido pelo MCP, a pedido do Tiago** (migration `20261013900001`):
  o GP dos três jobs (AMB-1003, AMB-1007 e AMB-1008/26) e dos três
  orçamentos deles passou para o GP que o Tiago indicou. No AMB-P005/26,
  que só tinha o GP Teste, o GP novo entrou no lugar dele como GP
  Responsável e em `projetos.responsavel_id`. Sete linhas `*.gp_corrigido`
  em `audit_events`.
- **Ficou como estava, aguardando o Tiago:** os 12 jobs com o GP como
  produtor, os 14 com administradora ou freelancer como produtora, a
  produtora que segue como GP Responsável do AMB-P003/26 e os 2 produtores
  GP Responsáveis do DEE-P001/26.
- **Varredura de usuários de teste em dados reais** (jobs, orçamentos,
  projetos e PPs): só o "Freelancer Teste" na Equipe do NOV-P004/26.

## ⚠️ Nota de 2026-10-14 — GP só quem pode ser GP, e a trava no envio para abertura (decisão 170)

- **A regra** está na decisão 170. Pode ser GP quem é membro ativo com o
  papel GP ou Administrador (`gps_ativos_do_tenant`, 55 pessoas). O campo
  "GPs Responsáveis" do projeto só oferece essas pessoas (a Equipe segue com
  os 97 membros); o "GP Responsável" do orçamento só oferece os GPs
  Responsáveis do projeto que podem ser GP (`gps_do_projeto`) — antes vinha
  também a Equipe do projeto. O servidor confere nos dois.
- **Trava no envio para abertura:** GP do orçamento que não pode ser GP
  trava o envio, mesmo sem ninguém ter mexido, com o nome e o motivo. O
  produtor não entra na trava (escolha do Tiago). Em 14/10/2026, nenhum dos
  30 orçamentos reais que ainda passam pelo envio trava.
- **Correção de dado (pedida pelo Tiago):** no AMB-P003/26 a produtora saiu
  dos GPs Responsáveis e ficou na Equipe; o GP do projeto passou a ser só o
  da migration `20261013900001` (`20261013900002`, auditoria
  `projeto.gp_corrigido`).
- **Conferido no navegador (logado como administrador):** Novo orçamento do
  DEE-P001/26 ofereceu 2 GPs (sem os 2 produtores cadastrados como GP nem a
  Equipe); "Editar projeto" do DEE-P001/26 ofereceu 57 GPs (55 + os 2
  gravados, que podem ser tirados) e a Equipe 97, fechado sem salvar; Novo
  projeto ofereceu 55; editor e agregada do TES-P001/26 ofereceram 2 GPs,
  sem o administrador que está só na Equipe. Pelo console, salvar o
  TES-P001/26-33 com uma produtora e com alguém só da Equipe como GP foi
  recusado, e editar o TES-P001/26 com uma produtora entre os GPs foi
  recusado com o nome dela; nada gravou. O envio com GP gravado sem o papel
  não foi exercitado no navegador: nenhum orçamento, nem de teste, tem esse
  estado, e criá-lo exigiria SQL direto.
- **Pendente:** o editor do job ("Responsável"), em commit próprio depois da
  conferência no navegador.
- **Pendências de regra (Tiago, 14/10/2026), registradas na decisão 170:** o
  GP como produtor do próprio job (12 jobs e 10 orçamentos) e administradora
  e freelancer como produtoras (14 jobs e 1 orçamento) ficam como estão;
  podem mudar no futuro.

## ⚠️ Nota de 2026-10-14 — A Equipe do projeto trava os responsáveis dos jobs (decisão 174)

- No "Editar projeto", o campo Equipe passa a travar também o GP e o
  Produtor Responsáveis de cada job vivo, como já travava o criador, os GPs
  e os produtores dos orçamentos. É a mesma Equipe que o botão "Equipe" do
  job e da visão agregada mostra.

## ⚠️ Nota de 2026-10-15 — O GP do orçamento pode vir de fora do projeto (decisão 176)

- O campo "GP Responsável" do Novo orçamento, do editor, do orçamento novo
  da agregada e do envio para abertura lista todo membro que pode ser GP,
  os GPs do projeto primeiro (`listarGpsParaOrcamento`,
  `lib/gps-para-escolha.ts`). Escolhido alguém de fora, o campo avisa, e ele
  entra nos GPs Responsáveis do projeto depois de gravar o orçamento ou de
  enviar o job (`incluirGpNoProjeto`, auditoria `projeto.gp_incluido`).
- Revisa a regra 3 da 170; a trava do envio para GP sem o papel continua.

## ⚠️ Nota de 2026-10-16 — importação da interna internacional da agência (revisão das decisões 072 e 110)

- Quando todas as abas do arquivo caem pelo mesmo motivo, a mensagem diz
  qual (antes, com 2+ abas, só "Confira o modelo"). Caso: a planilha
  internacional "Gen AI México" num orçamento de Evento, GOO-P003/26-01.
- Planilha internacional: as colunas do planejado saem do cabeçalho — a
  interna da agência traz H · USD antes do R$, e o planejado entrava
  deslocado (R$ 40,9 milhões na V4).
- Planilha internacional: o % do FEE é lido do fechamento (inclusive de
  dentro da fórmula, `=G26*13%`), e a prévia mostra o mesmo aviso de
  honorários diferentes do nacional. A importação não muda os honorários
  da versão.
- O texto da opção "Usar o planejado da planilha" deixou de citar as colunas
  H/I/J: "Os valores de R$, QT e D/M do bloco PLANEJADO da planilha."
- Conferido no navegador (16/10): a mensagem nas portas da versão
  (TES-P001/26-25) e da visão agregada ("Teste Mídia On 131"); a prévia das
  4 abas e a V4 importada como v2 do TES-P001/26-03 (dado de teste deixado:
  orçado R$ 42.549,10, planejado R$ 41.323,90, aviso de 13% × 12% e a
  auditoria com `honorarios_planilha_ignorado: 13`).

## ⚠️ Nota de 2026-10-19 — a empresa do job no envio para abertura

- **O quê:** a empresa do job aparece no envio para abertura, logo abaixo
  do Projeto, como no painel "Dados da produção" do financeiro:
  - no formulário "Enviar job para abertura", como apoio do campo
    Projeto ("Empresa: …"), para a primeira linha seguir com três campos
    (Projeto, Código do job, Cliente);
  - no resumo do envio ("Dados do job" e a confirmação), como a linha
    **Empresa** depois de Projeto.
- **O dado:** a empresa do PROJETO — que vira a do job, pelo gatilho
  `enforce_empresa_from_projeto`. Ela já vinha no select do projeto da
  página do orçamento; `FluxoAbertura` e `EnviarJobModal` ganharam a prop
  `empresaNome` (obrigatória).
- **Conferido no dev do worktree, como administrador:** o formulário do
  TES-P001/26-12 (aberto e fechado sem enviar) e "Ver dados do job" do
  TES-P001/26-07 (TES-1029/26) mostraram "Empresa Teste".

## ⚠️ Nota de 2026-10-19 (2) — a recusa do "Aprovar versão" diz que quem aprova é o GP

- **Por quê:** o produtor vê o "Aprovar versão" na barra do rodapé, mas
  `orcamentos.aprovar` é só de administrador e GP. Depois do "Sim, aprovar
  versão" ele recebia o genérico "Você não tem permissão para essa ação."
  (caso real: um produtor no AMB-1017/26, em 16/10, e outro orçamento em
  06/10). O Tiago viu as formas no protótipo (esconder, apagar ou trocar o
  botão por "Próximo passo") e escolheu manter o botão como está.
- **O quê:** a recusa de `aprovarVersao` passa a dizer "Só o GP pode aprovar
  a versão. Peça a aprovação ao GP responsável pelo orçamento." Só essa
  action mudou: as outras recusas por papel continuam com o texto genérico
  de `respostaPermissaoNegada`, e o `acao_negada` segue na auditoria.
- **Conferido no navegador (19/10), como Produtor Teste Claude:** no
  TES-P001/26-19 (v1 em rascunho), "Aprovar versão" → "Sim, aprovar versão"
  mostrou a mensagem nova no pop-up; a versão continuou em rascunho e a
  auditoria registrou o `acao_negada` de `orcamentos.aprovar`.

## ⚠️ Nota de 2026-10-21 — Exceções da aprovação exigem administrador (decisão 204)

- **Aprovar versão:** se qualquer item tem planejado maior que o orçado,
  ou se o **Resultado geral da versão inteira** é inferior a 20%, só o
  administrador aprova. O GP continua aprovando as demais versões.
  Exatamente 20% é permitido; sem planejado, o resultado continua
  travessão. As demais travas também se aplicam ao administrador.
- **Tela:** o total **orçado do item** fica vermelho quando excedido pelo
  planejado; a rentabilidade do cabeçalho e o Resultado geral em Totais
  ficam vermelhos abaixo de 20%, inclusive positivos. A barra de aprovação
  mostra o motivo e desabilita o botão para quem não é administrador.
- **Servidor e banco:** a action relê itens e parâmetros e usa os mesmos
  fechamentos da tela. Gatilhada no banco pela migration
  `20261021850001_limites_na_aprovacao_e_no_envio_da_pp.sql`, aplicada via
  MCP e conferida. Nacional/mensal, internacional e Mídia Off cobertos;
  nenhum dado existente foi reescrito. Tentativa negada entra na auditoria.
- Regras, arquivos e verificações na
  [decisão 204](../decisions/204-administrador-nas-excecoes-do-orcamento-e-da-pp.md).

- **Conferência no navegador (21/10/2026):** build de produção local,
  sessão de GP de teste. Avisos âmbar/vermelho, rascunho acima do orçado,
  recusa do servidor pela revisão, geração de PP dentro do limite, edição
  até o valor exato do orçado, bloqueio de um centavo excedente e segunda PP
  de R$ 0,01 sobre acumulado no limite. Mesma trava pela aba PPs. Realizado
  excedente vermelho em Bruto/Líquido; versão com Resultado geral 18,6% e
  item excedente com valores vermelhos e aprovação desabilitada. PP criada
  somente para conferir foi cancelada, sem envio ao financeiro; realizado
  do item retornou a zero. Exceções de administrador conferidas nos testes
  automatizados e SQL isolado, sem sessão administrativa de produção.


## Revisão visual — 22/10/2026 (decisão 204)

- Correção do pedido: o destaque vermelho vai no **total planejado** do
  item acima do orçado, incluindo a linha nova; o orçado conserva o azul.
  A comparação continua sobre o bruto, com destaque nas duas vistas.
- Resultado geral em Totais (inclusive Mídia Off): fundo, borda e rótulos
  mantêm o verde do planejado. Somente o percentual abaixo de 20% fica
  vermelho; sem resultado permanece neutro.
- Ajuste somente de apresentação; cálculos e permissões preservados.
- **Conferência:** build de produção, lint e tipos aprovados (apenas o
  aviso de ARIA anterior no `multi-select`); 40 testes existentes passaram.
  No navegador com GP de teste, orçado azul e planejado excedente vermelho,
  Resultado geral com fundo/rótulos verdes e só o percentual vermelho,
  realizado em `rgb(220, 38, 38)` nas vistas Bruto e Líquido. Prints da
  revisão de 22/10 capturados. Nenhum dado operacional alterado.


## Interno fora da decisão 204 e motivo com o percentual — 22/10/2026

- O **serviço Interno** (decisão 105) não passa pelos limites da aprovação.
  Lá o resultado geral é sempre 0%, e a regra barrava todo Interno de GP.
  Tela, action e gatilho leem a mesma marca (`investimento_interno` do
  serviço). Migration `20261022850001_interno_fora_dos_limites_da_aprovacao.sql`.
- O motivo de bloqueio mostra o resultado: "o resultado geral está em
  8,6%, abaixo do mínimo de 20%". Vale para a barra, o botão, a action e o
  gatilho.
- No Interno, o Resultado geral do cabeçalho e de Totais não fica vermelho
  abaixo de 20% (fica verde). Na agregada, só quando todo o projeto é Interno.
- Origem: a v1 do GOO-P005/26-01 recebeu a mensagem genérica porque o
  gatilho de 21/10 entrou no banco antes do deploy do código que traduz a
  recusa. Detalhes na revisão de 22/10 da
  [decisão 204](../decisions/204-administrador-nas-excecoes-do-orcamento-e-da-pp.md).


## Serviço no cabeçalho do orçamento — 22/10/2026

- A linha de dados do cabeçalho da versão mostra **"Serviço:"** logo antes
  de "Categoria:" (pedido do Tiago), para que se veja de cara se o orçamento
  é Interno ou de qual serviço é. Vem do embed `servico` que a página já
  lia; aparece só quando o orçamento tem serviço. O cabeçalho do job já
  mostrava o serviço na ficha.
- **Conferência:** como GP de teste, TES-P001/26-12 mostra "Serviço:
  Interno · Categoria: Evento" e TES-P001/26-03 mostra "Serviço: Ativação ·
  Categoria: Internacional". Tipos e lint limpos; print capturado.


## Planejado excedente em todas as planilhas — 22/10/2026

- O total planejado fica vermelho ao ultrapassar o orçado nas linhas,
  subtotais de grupo e totais comparáveis. A mesma regra cobre Jobs,
  leitura do financeiro, histórico e visões agregadas de Jobs/Orçamentos,
  além da referência do planejado no formulário da PP.
- Comparação sobre o bruto, antes do BV; a vista Líquido preserva o alerta.
  Igualdade e valores dentro do orçado mantêm o verde.
- Sem alterar cálculo ou permissão. Os tons alternativos do alerta e dos
  totais normais do realizado estão apenas no protótipo para escolha.
- **Conferência:** 40 testes existentes passaram. No build de produção
  local, navegador autenticado como GP de teste: Item 1 de Jobs e da
  visão agregada com R$ 20.000 planejados para R$ 10.000 orçados exibe
  apenas o total planejado vermelho; orçado azul e valores dentro do
  limite verdes. Bruto/Líquido preservam o alerta; print capturado.
  Sem alteração de dados operacionais.


## Paleta “Grafite e cinza” aprovada — 22/10/2026

- Opção 3 do protótipo completo: totais de Orçado/Planejado/Realizado
  grafite (`#292929`), unitário/QT/D/M cinza (`#606060`); subtotal e total
  geral seguem a mesma regra. Fundos, bordas e cabeçalhos preservados.
- Fonte única `NUMEROS_PLANILHA` em `_planilha/blocos.ts`, compartilhada
  pelas planilhas individuais, agregadas, financeiro/histórico e BV.
  Prévias de importação também usam totais neutros.
- Totais de custo excedentes preservam o vermelho vibrante com comparação
  sobre o bruto, mesmo na vista Líquido. Sublinha de BV cinza.
- Sem mudar cálculo, permissão, consulta, navegação, grade ou campos da PP.
  Estados especiais de errata/save e painéis de resultado preservados.
- **Verificação:** 41 testes de limites, composição do resultado,
  Mídia Off e prestação de verba passaram; build/lint/tipos aprovados
  (`NODE_OPTIONS=--max-old-space-size=8192`; permanece somente o aviso
  anterior de ARIA no `multi-select`). Navegador com build de produção e
  GP de teste: planilhas individuais de Jobs/Orçamentos, visão agregada
  de Jobs e mini-planilha do BV. Confirmados `rgb(41, 41, 41)` nos totais,
  `rgb(96, 96, 96)` em unitário/QT/D/M e `rgb(220, 38, 38)` nos totais
  excedentes, preservando fundos. Bruto/Líquido e BV conferidos, prints
  capturados. Nenhum dado operacional alterado.


## Exceção no fechamento do internacional — 22/10/2026 (decisão 206)

Caso do SOF-P002/26-01: a planilha da produção fechava em R$ 309.011,95
(sem IR retido no exterior, ISS abatido, taxa cambial fixa e fee de 13%) e o
sistema em R$ 314.064,17. Protótipo aprovado pelo Tiago (forma A, aviso A).

- **Linha de parâmetros do internacional:** Fee · Int. taxes · Impostos BR ·
  Int. transaction costs (sempre à vista, padrão R$ 0,00). No "Editar" as
  três taxas ficam **travadas para todos**; só o fee se edita ali.
- **Botão "Exceção"**, só para o administrador: pop-up com as três linhas,
  o padrão do sistema ao lado, motivo obrigatório, faturamento previsto
  simulado e conferência opcional com o invoicing da planilha; "Voltar ao
  padrão" remove. Com exceção, a linha mostra os valores em âmbar e o selo
  "Exceção no fechamento" (dica: taxas, motivo, quem e quando), e a cadeia
  dos Totais marca as linhas com "exceção".
- **Aprovação:** fora do padrão sem exceção é barrada; com exceção, 17,03%
  aprova.
- **Versão nova não herda a exceção** (criar, duplicar, importar, planilha do
  projeto): nasce em 18,02% · 19,53% · R$ 0. O gatilho do banco confere.
- **Câmbio em linha própria** com "Editar câmbio": moeda numa lista com
  busca (24 moedas ISO), data e cotação; **compra e venda = cotação ∓ 0,20**,
  calculadas na tela e no servidor. "Cotação: 5,0022 (02/06/2026)".
- **Resultado operacional vermelho abaixo de 20%** no cabeçalho e nos Totais
  (Interno fora).
- **Auditoria:** `versao_orcamento.editada` grava o antes e o depois de cada
  parâmetro; a exceção tem ações próprias.
- **Conferência:** no TES-P001/26-03 (internacional), como administrador:
  câmbio, exceção, aprovação com 17,03%, envio, fila, conferência e abertura
  do TES-1031/26 (não aberto; envio cancelado e versão de volta ao padrão).
  Gatilho testado numa transação desfeita como GP e administrador. Testes,
  tsc, lint e build limpos.

⚠️ **Orçamento que passa a Internacional (2026-11-25).** Trocar a categoria
para Internacional não mexia nas versões: a que nasceu nacional ficava com
int. taxes 0% e sem moeda, a aprovação barrava e o "Voltar ao padrão" só
aparecia com exceção registrada (P-0077/26-01, 24/11). Agora a troca leva as
versões abertas ao padrão (18,02% · 19,53% ou 0 · R$ 0,00) e à moeda USD, e
o pop-up "Exceção" mostra "Voltar ao padrão" também na versão fora do padrão
sem exceção. Ver a revisão de 25/11 na decisão 206.

## Código do projeto sem a sigla do cliente — 23/10/2026 (decisão 210)

Aplicada em 26/10/2026, ~17h10, na hora combinada com a frente do
Antonio, e publicada em seguida (`d413ac31`).

- **Formato:** projeto `P-NNNN/AA` (`AMB-P004/26` → `P-0002/26`), orçamento
  `P-NNNN/AA-NN`, projeto do financeiro `F-NNNN/AA`. Sequencial por letra e
  ano da criação; número nunca volta (registro de códigos usados, agora
  também no financeiro). Código de job não muda.
- **Conversão (26/10):** 107 projetos, 185 orçamentos, 80 projetos do
  financeiro e 152 rótulos da abertura, pela ordem de criação; um evento
  `*.codigo_trocado` por linha, com `decisao = '210'`. O projeto de teste
  `TES-P001/26` vira `P-0006/26`.
- **Troca de cliente:** não troca mais o código; saiu o aviso "o projeto
  ganha um código novo com a sigla…" do formulário.
- **`/orcamentos/novo`:** subtítulo `P-NNNN/AA`.
- **Conferência:** ensaio por SELECT com o de-para inteiro (sem repetição,
  todo orçamento com o prefixo do projeto). Testes do gerador, tsc, lint e
  build no worktree; banco conferido depois da troca (ver a decisão 210,
  §6).

## Apresentações do projeto e "Editar orçamento" em pop-up — 26/10/2026 (decisão 213)

Primeira entrega do protótipo aprovado em 26/10
(https://claude.ai/artifact/UxASwkRtQgA4GzFEinYTtQ).

- **Campo "Apresentação"** no formulário do projeto, opcional, ao lado da
  Equipe: PDF, PowerPoint ou Keynote, até 50 MB cada, quantos forem.
  Escolher sobe na hora; o que subiu e não foi salvo sai do bucket. Tirar
  um arquivo já gravado e salvar apaga o arquivo. Ver a decisão 213.
- **"Editar orçamento" virou pop-up centralizado**, no desenho do "Novo
  orçamento", em vez do painel lateral. Campos, rodapé (status, Arquivar,
  Excluir) e regras não mudaram.
- **Conferência:** no P-0006/26, como administrador: anexar um PDF e um
  `.xlsx` (recusado com o motivo), salvar (linha e arquivo no bucket),
  anexar outro e fechar sem salvar (saiu do bucket), abrir pela ficha do
  job. "Editar" do `P-0006/26-33` abre o pop-up. tsc e lint limpos.

## Cliente e marca no orçamento — 26/10/2026 (decisão 215)

Terceira entrega do protótipo aprovado em 26/10
(https://claude.ai/artifact/UxASwkRtQgA4GzFEinYTtQ).

- **Projeto sem Cliente e Marcas.** Empresa e Regionais ficam. A coluna
  `projetos.cliente_id` virou opcional e legado (resposta do Tiago:
  opção 1).
- **Orçamento com Cliente e Marca** (Novo, Editar e o da agregada), com o
  "+" da marca e a sugestão do último orçamento do projeto.
- **Envio para abertura:** Serviço e Categoria sobem; Cliente e Marca
  descem e ficam editáveis, e voltam para o orçamento na confirmação. O
  código do job segue a sigla do cliente escolhido (a prévia muda na hora);
  o reenvio mantém o código, inclusive o código guardado do job devolvido.
  ⚠️ Revisto no mesmo dia — ver a nota seguinte.
- **Projeto com vários clientes:** lista, filtro, cabeçalho, agregada e a
  planilha exportada mostram os clientes dos orçamentos.
- **Conferência:** no P-0006/26, como administrador: Editar projeto salvo
  sem cliente (o antigo ficou guardado); "Novo orçamento" nasce com o
  cliente e a marca do último; o rascunho "ZZ Teste 158 planilha de um
  mês" passou para o cliente de teste "Teste 22" (TET) pelo Editar — o
  projeto passou a mostrar "Teste, Teste 22" no cabeçalho e na lista;
  envio do "Teste Interno 105 · nacional" aberto e fechado sem enviar,
  com o código indo de TES-1033/26 para TET-1001/26 ao trocar o cliente.
  Não criei orçamento novo: não há produtor de teste na lista, e uma pessoa
  real entraria na lista "Meus" dela. Views de rentabilidade, saves,
  faturamento pendente e fluxo de caixa conferidas por hash antes e depois.

## ⚠️ Nota de 2026-10-26 — O código do job segue sempre o cliente (revisão da decisão 215)

- O Tiago reviu a resposta do reenvio: "Se o cliente mudar o codigo sempre
  deve mudar para ficar de acordo com o novo cliente". O job devolvido
  reenviado com cliente de outra sigla ganha código novo (audit
  `job.codigo_trocado`); com a mesma sigla, fica. O código guardado do job
  cancelado (decisão 128) volta só com a mesma sigla, como antes.
- Novo registro `codigos_de_job_usados` (migration `20261026800006`): o
  número antigo fica queimado. O gerador e a prévia leem dele.
- **Conferência:** prévia do envio do "Teste Interno 105 · nacional" no
  P-0006/26 (TES-1033/26 → TET-1001/26 ao trocar o cliente), sem enviar.
  Em 27/10, com autorização do Tiago, o reenvio foi exercido no mesmo
  orçamento: enviado como TES-1033/26 (cliente Teste), reprovado pelo
  financeiro, reenviado com o cliente Teste 22 → TET-1001/26 (audit
  `job.codigo_trocado`); reprovado de novo e reenviado com o cliente Teste →
  TES-1034/26 (o 1033 não voltou). Os três códigos ficaram no registro. No
  fim, "Cancelar envio à abertura": o job ficou cancelado e o orçamento
  voltou a Aprovado. A confirmação do reenvio diz "com código novo, porque
  o cliente mudou" quando o código troca.

## O código do projeto sai das telas — 27/10/2026 (decisão 217)

- O código do projeto e o do orçamento deixam de aparecer: sai a coluna
  "Código" da lista de projetos (com o funil e a ordem dela; o nome virou o
  link), a linha do código acima do título na página do projeto e na
  agregada, "Código do projeto:" no Editar projeto, os subtítulos de Novo
  projeto e Novo orçamento, o código do campo travado "Projeto" e do cartão
  "Descritivo". A busca da lista casa nome, campanha e cliente.
- A faixa do projeto (comum às 8 telas) mostra só o nome no chip, nas dicas,
  no menu "Todos" e no balão do Voltar ("Voltar para Teste").
- A faixa "Job cancelado" diz o nome do projeto do financeiro inativado.
- Planilha exportada: A1 só com o nome e arquivo `orcamentos-<nome>.xlsx` /
  `interna-<nome>.xlsx`.
- Abas da faixa, cartões da agregada e seções da planilha exportada seguem a
  criação (era o código, mesma ordem).
- **Conferência (27/10/2026):** no Chrome, logado como administrador, no
  `P-0006/26 · Teste` e nos jobs TES do projeto: um verificador procurou
  `P-`/`F-NNNN/AA`, "código do projeto" e "nome ou o código" no texto
  visível, nas dicas e nos placeholders de cada tela e pop-up — zero em
  todas. Prints de antes e depois na página
  https://claude.ai/artifact/V2i6P4pthYtNJahKEAnWJG.

## Os três meses do trimestre — 27/10/2026 (decisão 219, entrega 1)

- Novo orçamento / Editar (Fee e Always On): escolher o Início previsto
  preenche o Fim com o último dia do trimestre (só com o fim vazio, antes
  do início ou em outro trimestre). Abaixo das datas, "Meses da planilha"
  com os meses do período; o × ao lado do último mês tira o mês e o fim
  volta ao último dia do mês anterior; o primeiro mês não tem ×; o do meio
  fica apagado. O mês do trimestre que ficou de fora aparece em âmbar.
- A régua chama "Total" o bloco que era "Trimestre", e a tela do orçamento
  abre nele sem `?mes=` (antes abria no primeiro mês).
- Na vista Total, a barra de cada mês aberto ("Recolher todos" dos grupos,
  "Save", "Exibir") fica acima da linha do mês.
- **Conferência (27/10/2026):** no navegador, logado como administrador, no
  `P-0006/26 · Teste`: "Teste Always On" abriu no Total com a barra acima
  de outubro; no Novo orçamento (sem gravar), Always On + início 01/10
  preencheu 31/12, o × de dezembro levou o fim a 30/11 e o aviso "Dezembro
  fica de fora do 4º trimestre de 2026" apareceu.

## ⚠️ Nota de 2026-10-27 — mês incluído pela errata do job (decisão 219, entrega 2)

- Quando a errata do job inclui um mês do trimestre, ele aparece também
  na versão aprovada, vazio, com o agrupamento "Incluído pela errata do
  job"; a régua mostra "Incluído pela errata do job" no lugar do resultado.
  O período do orçamento não muda.


## ⚠️ Nota de 2026-10-27 — Comitê de Aprovações (decisão 223)

A exceção da 204 deixou de ser "só o administrador". Quando uma regra ligada pega, o "Aprovar versão" do GP vira "Solicitar aprovação" (motivo obrigatório); a versão fica aguardando o Comitê, só leitura (também no banco), com "Cancelar envio". Devolvida, mostra o comentário; aprovada pelo Comitê, segue para a abertura.

- Regras configuráveis em **Comitê de Aprovações → Configurações**
  (`comite_config`); sem linha, os padrões de antes (20%, planejado e
  realizado acima do orçado, linha vermelha fora, administrador direto).
- **Volta ao Comitê só se piorar:** depois de aprovada pelo Comitê, a versão do mesmo orçamento é aprovada direto pelo GP enquanto não tiver mais itens com planejado acima do orçado nem Resultado geral menor.
- Banco: `comite_pedidos` + os gatilhos da 204 lendo as regras e as
  aprovações (`20261027970001`, `20261027970002`).
- Detalhes na [decisão 223](../decisions/223-comite-de-aprovacoes.md).

## ⚠️ Nota de 2026-10-28 — O GP registra a exceção no fechamento (decisão 225)

- O botão **Exceção** da versão internacional vale para o administrador e
  para o GP (`orcamentos.excecao_fechamento` e o gatilho
  `versao_fechamento_internacional_no_padrao`).
- Regra nova do Comitê, ligada por padrão e a última de "Abertura de job":
  versão com exceção registrada só é aprovada pelo Comitê. O pedido aprovado
  cobre enquanto as três taxas forem as do retrato; de volta ao padrão, a
  regra sai. O administrador segue a chave "aprova direto na tela".
- Migration `20261028500001_excecao_no_fechamento_pelo_gp_e_comite.sql`.
  Ver [225](../decisions/225-excecao-no-fechamento-pelo-gp-e-comite.md).
## ⚠️ Nota de 2026-10-28 — a versão aprovada mostra as erratas do job (decisão 226)

- Com job aberto, a versão aprovada mostra a planilha do job (sem linha
  vermelha e sem a cancelada), lida por `lib/data/versao-aprovada-do-job.ts`.
  A versão gravada não muda. Ficam de fora job devolvido, cancelado e Mídia
  Off.
- Botão **"Histórico"** à esquerda do "Exibir": "Aprovada pelo cliente" e
  cada errata / alteração do financeiro / save, com faixa e destaque. É um
  contexto (`versoes/[versaoId]/historico-do-orcamento.tsx`) lido pela
  `PlanilhaVersao`, pela `GruposSection`, pela `ItensTable` e, no mensal, pela
  `PlanilhaMensalDoHistorico`.
- A exportação da versão aprovada sai sempre com a planilha de hoje.

## ⚠️ Nota de 2026-10-29 — "Aprovada pelo cliente" sem o mês da errata (decisões 219 e 226)

- No Histórico do orçamento mensal, o mês que a errata do job incluiu não
  aparece mais nas vistas anteriores a ela ("Aprovada pelo cliente"); volta
  no momento da errata. Conferido no orçamento do TES-1035/26.

## ⚠️ Nota de 2026-10-30 — barra, "Recolher" e linha do mês no mensal (decisão 219)

- "Recolher grupos" na célula vazia do cabeçalho da tabela; no Total, o dos
  meses vira "Recolher meses", ao lado do título do trimestre.
- Tela de um mês: "Save"/"Histórico"/"Exibir" na linha do título do mês.
  Total: a barra do primeiro mês aberto na linha do título do trimestre.
- Linha do mês aberto colada à planilha, com Faturamento, Resultado op. e
  Rentabilidade; sem Custo planejado e sem "Abrir {mês}".
- Vale também para a planilha interna do job mensal (produção e
  financeiro); o job comum e a Mídia Off seguem como eram. Ver a nota de
  30/10 na decisão 219.

⚠️ **Recusa do envio para abertura à vista (2026-10-30).** Relato da produção:
o formulário "ficava voltando" pedindo para alterar o nome, sem mensagem. O
nome nunca foi o problema: na recusa do servidor o formulário reabria, o Radix
focava e selecionava o Nome do Job (contorno vermelho igual ao de erro), e o
motivo ficava no fim da janela, depois do Descritivo.
- A abertura do formulário não foca mais o nome; o foco fica no diálogo.
- A recusa aparece numa faixa dentro do cabeçalho, acima da linha divisória
  ("O job não foi enviado."), com a tela levada ao início do campo recusado.
  Erro de campo sem lugar na tela entra na faixa.
- "Confirmar dados" com pendência rola até o primeiro campo e lista no rodapé
  o que falta.
- Toda recusa grava `job.envio_para_abertura_recusado` na auditoria (versão,
  mensagem e campos). Sem isso não havia como saber o que o servidor respondeu.
  Conferido no P-0006/26 com e-mail acentuado, que a tela aceita e o servidor
  recusa. O motivo das recusas relatadas continua desconhecido até a próxima
  tentativa ser registrada.

## ⚠️ Nota de 2026-11-03 — a versão aprovada mostra os parâmetros do job (decisão 233)

- `planilhaDoJobNaVersao` (`lib/data/versao-aprovada-do-job.ts`) traz os
  `parametros` do job; a página da versão, a exportação da versão e a do
  projeto passam a versão por `comParametrosDoJob`. Honorários, impostos,
  taxas e câmbio que o financeiro ou uma errata mudaram aparecem no
  orçamento; a versão gravada não muda.
- O Histórico do orçamento põe no contexto os `parametros` da versão
  escolhida: `PlanilhaVersao` e `PlanilhaMensalDoHistorico` fecham a
  planilha e os Totais com eles. `HistoricoDoOrcamento` recebe
  `modeloPlanilha` no lugar dos percentuais.
- O estado do Histórico envolve a página inteira da versão (a faixa vai
  por `FaixaDoHistorico`), e a linha de parâmetros e o resumo do topo
  (`MetaVersaoDoHistorico`, `ResumoDoHistorico`) mostram a versão escolhida.



## ⚠️ Nota de 2026-11-09 — o save avulso como saldo na planilha (decisão 247)

- O save faturado sem job pelo financeiro (save avulso) entra na lista de saldos do pop-up de save, numa seção "Save avulso · faturado sem job", com o nome dele e a NF. A aba do pop-up passou a "Consumir save" e o botão a "Selecionar saldo".
- O save do orçamento inteiro (154) também consome um save avulso: "Consumir um saldo do cliente…" (`versao_save_consumir_avulso`, `versoes_orcamento.save_consumo_avulso_id`). A faixa diz 'Consumindo o saldo do save “Nome”'.
- O consumo segue o save de hoje: rascunho reserva, a aprovação da versão confere o crédito, a abertura aprova o pedido. A importação por cima de uma versão que consome um save avulso confere o crédito antes de apagar as linhas.
- Na coluna Save, o nome do save avulso corta com reticências; a dica traz o nome inteiro.


## ⚠️ Nota de 2026-11-18 — o projeto do job de pagamentos fica fora de Orçamentos (decisão 266)

- O job de pagamentos, criado pelo financeiro, tem um projeto e um orçamento aprovado e vazio, que ancoram a planilha do job. Os dois não aparecem em Orçamentos (`projetos.de_pagamentos`), e o serviço e a categoria Pagamentos não aparecem para escolha nos formulários de orçamento nem em Cadastros › Categorias.
- **Fechado de vez (18/11):** as páginas de Orçamentos desse projeto redirecionam para a visão agregada dos jobs (`orcamentos/[projetoId]/layout.tsx`), as ações de orçamento recusam o projeto e o gatilho `guarda_orcamento_de_pagamentos` (migration `20261118700002`) recusa orçamento novo nele fora da função de criação.

## ⚠️ Nota de 2026-11-30 — no serviço Mídia, a planilha é escolhida (decisão 287)

- **Campo Planilha** no formulário do orçamento (só no serviço Mídia, depois de Serviço e Categoria): "Planilha de mídia" ou "Planilha tradicional", sem padrão e obrigatório. Grava `orcamentos.planilha_midia`; o modelo vem de `modeloEfetivoDaPlanilha` / `modelo_efetivo_da_planilha` (nulo = a categoria decide, como antes). Na de mídia, Início e Fim viram obrigatórios.
- **Trocar:** no "Editar", enquanto não houver versão aprovada nem job; com itens, o pop-up "Trocar a planilha?" ("Sim, trocar e apagar os itens") e a RPC `trocar_planilha_da_midia` apagam itens, agrupamentos e meses de todas as versões (auditoria `orcamento.planilha_trocada`). Depois, "Com versão aprovada, a planilha não muda.".
- **Tradicional na mídia:** planejado = orçado travado, como no Interno (`midiaTradicional` em `PlanilhaVersao`/`itens-table`, ramo novo de `planejado_espelha_orcado`); tipos A · Direto, A · Repasse, B e D. Nos orçamentos de antes, só nos sem versão aprovada e sem job vivo (revisão abaixo). Desde 07/12/2026 a tradicional é a planilha mensal (decisão 300, nota abaixo).
- **Planilha de mídia na Mídia On:** o "Novo meio" lista Digital · Portais, Plataformas e Programática (`meiosDaCategoria`); a Mídia Off segue com os de antes. Plataformas e programática usam a `SecaoDigital` (verba, % retido, veiculado, honorários, imposto, total; CPM, impressões, CTR e cliques só informam). A configuração da versão ganhou "Comissão do digital" (sobre a nota da plataforma ou sobre o veiculado, `versoes_orcamento.comissao_digital_base`).
- **% retido:** a linha herda do cadastro do veículo ao ganhar o veículo e pode ajustar. Com a comissão sobre o veiculado, linha sem % trava a aprovação (`linhasSemRetido` em `bloqueioAprovacaoVersao`).
- **Totais:** linhas "Plataformas · B (pela California)" e "Impostos do digital (por fora)"; o faturamento previsto soma as notas das plataformas em B e o imposto do digital.
- **Banco:** migrations `20261129960001`, `20261129960002`, `20261129960003` e `20261130960001`.
- **Conferido no Sandbox:** "ZZ Teste Mídia On digital (287)" (A e B com 12,15%, Comitê, job TET-1009/26) e "ZZ Teste Mídia Off tradicional (287)" (espelho, tipos e troca para a planilha de mídia). Números na decisão 287.
- **Fica de fora:** exportação e importação da planilha de mídia seguem desligadas.

## ⚠️ Nota de 2026-11-30 (2) — orçamentos de Mídia On de antes, sem aprovação, seguem a regra dos novos (revisão da 287)

- **Antes:** o orçamento de Mídia On sem a planilha gravada ficava com o planejado livre, e o "Editar" recusava passá-lo para a Mídia Off.
- **Agora:** os sem versão aprovada e sem job vivo passaram à tradicional, com o planejado = orçado (`adotar_planilha_tradicional_da_midia`, migration `20261130960001`): 5 orçamentos e 6 linhas na produção, todas com o planejado em R$ 0,00 antes. Daí em diante seguem a regra dos novos, inclusive a troca e a passagem para a Mídia Off.
- **"Cancelar aprovação"** (`cancelarAprovacaoVersao`) chama a mesma função: o orçamento de antes que volta a não ter aprovação passa à tradicional na hora.
- O aprovado ou com job continua com o planejado livre, e a passagem para a Mídia Off é recusada ("já foi aprovado: ele não passa para a Mídia Off. Crie um orçamento novo.").
- **Conferido no Sandbox:** Mídia On nova na tradicional, Mídia On → Mídia Off → Mídia On com 2 itens sem pop-up; troca recusada pelo servidor depois da aprovação e com job.

## ⚠️ Nota de 2026-11-30 (3) — o job cancelado não barra a troca da planilha (revisão da 287)

- **Antes:** a troca de planilha recusava o orçamento com qualquer job, mesmo cancelado; o campo Planilha também travava com o job cancelado que guardou o código (decisão 128).
- **Agora:** só o job vivo e a versão aprovada barram (Tiago, 30/11: "Se o job foi cancelado, ele não importa"). A troca apaga a cópia da planilha que ficou no job cancelado — o job fica, com código, status e histórico — e recusa se ela tiver PP (migrations `20261130960002` e `20261130960003`; `planilhaTravada` em `[orcId]/page.tsx` não olha mais o job reservado).
- **Conferido no Sandbox:** TET-1012/26 (envio e aprovação cancelados) — troca para a planilha de mídia feita, job cancelado sem a cópia da planilha. Na produção, o UNA-1001/26 é o único caso; nada foi apagado lá (só na troca, se alguém fizer).

## ⚠️ Nota de 2026-12-07 — a tradicional da Mídia é a planilha mensal (decisão 300)

- **Antes:** no serviço Mídia, a "Planilha tradicional" era a nacional: um grupo só, sem meses, e o job faturava uma vez. A GP do P-0018/26-01 não tinha onde pôr outubro, novembro e dezembro.
- **Agora:** a tradicional é a planilha mensal do Fee e do Always On — meses, Total, "Copiar itens de outro mês", "Editar meses" e, no job, a régua "Meses do job" e o faturamento por mês. Sem opção nova no campo Planilha. A regra da 287 continua: tipos A, AR, B e D, planejado = orçado em cada mês (`PlanilhaMensal` recebe `midiaTradicional`). Período obrigatório num trimestre; mês sem item trava a aprovação; o orçamento nasce só na tela "Novo orçamento".
- **Os 5 que já estavam na tradicional** (P-0011, P-0018, P-0019, P-0041 e P-0184/26-02) ganharam os meses do período, com as linhas no 1º mês (migration `20261207970001`); o total não mudou. O de Mídia aprovado antes da 287 segue nacional.
- **Troca mídia ↔ tradicional:** a RPC refaz os meses nas duas; o formulário não pergunta também "entrar no mensal".
- **Leituras do modelo que pegavam a categoria** passaram ao efetivo: conferência da planilha na abertura, saves da abertura, errata (meses enviados), alteração do financeiro, histórico do job, exportação do projeto e o mês novo pela errata (`registrar_errata_do_job`).
- **Conferido no Sandbox:** "ZZ Teste Mídia tradicional mensal (300)" criado pela tela (Fim 31/12 automático, meses out–dez, tipo A, planejado espelhado, "Copiar itens" para novembro e dezembro, aprovação pedindo os meses e indo ao Comitê pelo resultado); TET-1010/26 (convertido) com "Meses do job" e o faturamento de novembro.


## ⚠️ Nota de 2026-12-17 — save em lote na planilha do orçamento (decisão 325)

- **Menu "Save":** "Selecionar linhas" e "Selecionar todas" no lugar de
  "Gerar save em todas as linhas" e "Consumir um saldo do cliente…";
  "Retirar todos os saves" ficou. Com o orçamento inteiro ligado (154), a
  seleção trava com o motivo; o produtor só tem o "Retirar todos".
- **Rodapé do lote** no lugar do rodapé de aprovação enquanto se marcam as
  linhas. O pop-up (Gerar / Consumir / Retirar) grava só na planilha: o save
  vai ao financeiro com o job, no "Enviar para abertura".
- **Orçamento inteiro pelo lote:** com todas as linhas da versão marcadas,
  a caixa "Orçamento de save" (gerar) ou "Orçamento pago por …" (um saldo
  que paga tudo) liga o modo da 154.
- Linha com BV fica de fora do "gerar" (linha em save não aceita BV).

⚠️ **Outros CNPJs no cadastro do cliente (2026-12-27), decisão 362.** O `ClienteForm` (página e janela do projeto) tem
"+ Adicionar CNPJ" embaixo do campo CNPJ (`outros-cnpjs.tsx`, tabela `cliente_cnpjs`). Sem nota, exclui; com nota, só
inativa, e o banco garante. CNPJ de outro cliente ativo oferece "Trazer para este cliente" (cadastro sem job, nota nem
orçamento, que fica inativo) ou "Usar nos dois". `outrosCnpjs` é prop obrigatória do formulário. Diferente das marcas e
dos portais, o que não vem no envio fica como está. A busca da lista de clientes deixou de trazer todo cliente com CNPJ
quando se digita um nome.
