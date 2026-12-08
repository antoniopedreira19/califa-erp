# People Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar a rota `/rh/dashboard` com KPIs executivos (headcount, movimento, turnover, folha), gráficos (movimento mensal, composição por empresa/regional/área, custo com toggle por tipo) e seção de diversidade — tudo filtrável por Ano e Empresa, consumindo o que o banco já tem.

**Architecture:** Server component em `app/(app)/rh/dashboard/page.tsx` com `force-dynamic`. Toda agregação pesada roda em funções puras testáveis em `lib/rh/dashboard-*.ts`, orquestradas por um `queries.ts` com `Promise.all`. Gráficos são ilhas client (`"use client"`) com `recharts` em `dynamic import` pra não inflar o bundle. Filtros usam `searchParams` — zero estado client complexo. Reaproveita `lib/ferias/alocacao-dominante.ts` pra regional dominante; nova função análoga pra empresa dominante.

**Tech Stack:** Next.js App Router + React Server Components, TypeScript, Supabase SSR client, Recharts (novo), `node --import tsx --test` + `node:assert/strict` pros testes unitários (padrão do repo).

**Spec:** [docs/superpowers/specs/2026-12-08-people-dashboard-design.md](docs/superpowers/specs/2026-12-08-people-dashboard-design.md)

## Global Constraints

- **Permissão:** `administrador | rh | financeiro`. Redirect pra `/home?reason=sem_permissao_rh` se diferente.
- **Multi-tenant:** toda query filtra `tenant_id = session.activeTenant.id`.
- **Janela:** filtro `?ano=YYYY` default = `new Date().getFullYear()` (horário SP).
- **Filtro empresa:** `?empresa=<uuid>` default = `undefined` (todas); afeta headcount, movimento e custo. Diversidade sempre global ao tenant.
- **Folha — competências consideradas:** `tipo IN ('salario', 'ferias', 'decimo_terceiro_1a_parcela', 'decimo_terceiro_2a_parcela', 'decimo_terceiro_adiantamento', 'rescisao')`, `status IN ('enviada', 'aprovada', 'paga')`, sem filtrar `origem` (CLT e PJ juntos).
- **Badges do gráfico de custo:** `Salário`, `Férias`, `13º` (agrega as 3 competências de 13º), `Rescisão`. Todos ligados por default. Toggle client-side.
- **Headcount ativo:** `colaboradores.status = 'ativo' AND tenant_id = ?`.
- **Composição por empresa/regional:** empresa/regional **dominante** da alocação vigente (`data_fim IS NULL`). Sem alocação → "Sem empresa"/"Sem regional". Dominância segue `regionalDominante()` em `lib/ferias/dashboard-agregacoes.ts` (empate por nome ASC).
- **Diversidade:** foto `status = 'ativo'`. Valores `null`, `'prefiro_nao_informar'` e, pra PCD, `'prefiro_nao_informar'` viram "Não informado".
- **Performance (`docs/PERFORMANCE.md`):** server queries em `Promise.all`; `prefetch={false}` no card da central; gráficos em `dynamic(() => import(...), { ssr: false })`; `force-dynamic` na rota.
- **Dados pessoais:** nada identificável individual na tela. Sem lista nominal em nenhum componente.
- **Linguagem:** strings visíveis ao usuário em pt-BR com acento correto. Identificadores podem ficar sem acento.
- **Visual (`docs/09-identidade-visual-ui.md`):** cards `shadow-soft`, ícone lucide em bolinha `bg-california-red/10 text-california-red`, fonte Inter, PageHeader padrão. KPIs replicam o estilo de `FinanceiroCard` em `app/(app)/financeiro/page.tsx`.
- **Formato de moeda:** nova helper `formatarBRLAbreviado(valor)` em `lib/rh/dashboard-formatos.ts` (ex: "R$ 1,2M", "R$ 820k", "R$ 450"). Formatar centavos usa `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`.

## Review Focus

Cenários que a spec implica mas poucos testes óbvios cobrem — cada um tem o teste pinado na task dona:

1. **Colaborador sem alocação vigente** cai em "Sem empresa"/"Sem regional" e NÃO some do headcount. (Testado em Task 2.)
2. **Dezembro com 13º + salário no mesmo mês** soma os dois no "Custo da Folha", mas o KPI "Folha bruta do mês" também consolida (badges só mexem no gráfico). (Testado em Task 3.)
3. **Rescisão no mês N** reduz o headcount do mês N+1 na reconstrução de "headcount médio YTD" usada no turnover. (Testado em Task 2.)
4. **Diversidade com `prefiro_nao_informar` + `null`** agrega os dois em "Não informado" (não vira dois buckets). (Testado em Task 2.)
5. **Empresa filtrada no topo** restringe headcount/movimento/custo ao subconjunto, mas diversidade segue global. (Testado em Task 4.)

---

### Task 1: Setup — dependência Recharts, helper de moeda, card "Dashboard" na central `/rh`

**Files:**
- Modify: `package.json` (dep nova `recharts`)
- Create: `lib/rh/dashboard-formatos.ts`
- Test: `lib/rh/dashboard-formatos.test.ts`
- Modify: `app/(app)/rh/page.tsx` (adicionar card "Dashboard" ligando pra `/rh/dashboard`)

**Interfaces:**
- Consumes: nada de novo.
- Produces:
  - `function formatarBRLAbreviado(valor: number): string` — regra: `>= 1_000_000` vira "R$ X,YM"; `>= 10_000` vira "R$ Xk" (sem decimal); `>= 1_000` vira "R$ X,Yk"; demais vira "R$ X" (inteiro). Negativos preservam sinal com prefixo "−".
  - `function formatarBRLCompleto(valor: number): string` — wrapper de `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`.
  - `function formatarDelta(atual: number, anterior: number): { texto: string; sinal: '+' | '−' | '='; }` — retorna "+N" / "−N" / "0"; sinal usado pra cor.

- [ ] **Step 1: Escrever testes falhos em `lib/rh/dashboard-formatos.test.ts`**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatarBRLAbreviado, formatarBRLCompleto, formatarDelta } from "./dashboard-formatos";

test("formatarBRLAbreviado: milhões com 1 casa", () => {
  assert.equal(formatarBRLAbreviado(1_234_567), "R$ 1,2M");
});
test("formatarBRLAbreviado: dezenas de milhares sem decimal", () => {
  assert.equal(formatarBRLAbreviado(54_000), "R$ 54k");
});
test("formatarBRLAbreviado: milhares com 1 casa", () => {
  assert.equal(formatarBRLAbreviado(1_200), "R$ 1,2k");
});
test("formatarBRLAbreviado: inteiro abaixo de mil", () => {
  assert.equal(formatarBRLAbreviado(450), "R$ 450");
});
test("formatarBRLAbreviado: negativo preserva sinal", () => {
  assert.equal(formatarBRLAbreviado(-1_200_000), "−R$ 1,2M");
});
test("formatarBRLCompleto: formato pt-BR com centavos", () => {
  assert.match(formatarBRLCompleto(1234.5), /R\$\s?1\.234,50/);
});
test("formatarDelta: positivo", () => {
  const d = formatarDelta(120, 100);
  assert.equal(d.texto, "+20");
  assert.equal(d.sinal, "+");
});
test("formatarDelta: negativo", () => {
  const d = formatarDelta(80, 100);
  assert.equal(d.texto, "−20");
  assert.equal(d.sinal, "−");
});
test("formatarDelta: zero", () => {
  assert.equal(formatarDelta(100, 100).sinal, "=");
});
```

- [ ] **Step 2: Rodar `node --import tsx --test lib/rh/dashboard-formatos.test.ts` e confirmar que falham por módulo inexistente**

Expected: FAIL com `Cannot find module`.

- [ ] **Step 3: Implementar `lib/rh/dashboard-formatos.ts`**

Sem corpo aqui — o teste e as assinaturas determinam. Nota: usar `Math.abs` + prefixo `"−"` (minus sign real, U+2212) pra combinar com o visual do ERP; `toFixed(1)` + `replace('.', ',')` pra decimal pt-BR.

- [ ] **Step 4: Rodar testes e confirmar PASS**

Run: `node --import tsx --test lib/rh/dashboard-formatos.test.ts`

- [ ] **Step 5: Instalar recharts**

Run: `npm install recharts@^2`
Verificar que `recharts` aparece em `dependencies` do `package.json`.

- [ ] **Step 6: Adicionar card "Dashboard" em `app/(app)/rh/page.tsx`**

- Importar `BarChart3` de `lucide-react` (ou `LayoutDashboard`).
- Inserir `<RhCard>` como PRIMEIRO card da grade, antes de Contratações.
- `href="/rh/dashboard"`, `prefetch={false}`, `title="Dashboard"`, `description="Visão panorâmica do time: headcount, movimento, custo da folha e diversidade."`.
- Sem `count` (não é fila).

- [ ] **Step 7: Rodar `npm run typecheck` e `npm run lint`**

Expected: ambos limpos.

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json lib/rh/dashboard-formatos.ts lib/rh/dashboard-formatos.test.ts "app/(app)/rh/page.tsx"
git commit -m "feat(rh/dashboard): setup — recharts, helpers de moeda e card de entrada"
```

---

### Task 2: Agregações puras — movimento, composição, diversidade, turnover

**Files:**
- Create: `lib/rh/dashboard-agregacoes.ts`
- Test: `lib/rh/dashboard-agregacoes.test.ts`

**Interfaces:**
- Consumes: tipos crus a serem injetados pelo chamador (inputs são arrays simples, não dependem do Supabase).
- Produces:
  - `type ColaboradorMinimo = { id: string; status: 'ativo' | 'inativo'; data_admissao: string; data_encerramento: string | null; empresa_id: string | null; regional_id: string | null; area: string | null; genero_identidade: string | null; etnia: string | null; orientacao_sexual: string | null; pcd: string | null; possui_filhos: boolean | null }`
  - `type RescisaoMinima = { colaborador_id: string; data_rescisao: string }`
  - `type MovimentoMensal = { mes: number; contratacoes: number; rescisoes: number }`
  - `type ComposicaoItem = { chave: string; label: string; total: number }`
  - `type DiversidadeBloco = { chave: string; label: string; fatias: Array<{ chave: string; label: string; total: number }>; naoInformado: number }`
  - `function agregarMovimentoMensal(input: { ano: number; colaboradores: Array<Pick<ColaboradorMinimo,"id"|"data_admissao"|"empresa_id">>; rescisoes: Array<RescisaoMinima & { empresa_id: string | null }>; empresaFiltrada: string | null }): MovimentoMensal[]` — retorna 12 posições (mes 1..12). `empresaFiltrada` filtra por `empresa_id` equivalente.
  - `function agregarComposicao(colaboradoresAtivos: Array<Pick<ColaboradorMinimo,"id"|"empresa_id"|"regional_id"|"area">>, labels: { empresas: Map<string,string>; regionais: Map<string,string> }, empresaFiltrada: string | null): { porEmpresa: ComposicaoItem[]; porRegional: ComposicaoItem[]; porArea: ComposicaoItem[] }` — ordem por total desc; limita 8 fatias, resto em "Outros"; sem valor → "Sem empresa"/"Sem regional"/"Sem área".
  - `function agregarDiversidade(colaboradoresAtivos: Array<Pick<ColaboradorMinimo,"genero_identidade"|"etnia"|"orientacao_sexual"|"pcd"|"possui_filhos">>): DiversidadeBloco[]` — retorna 5 blocos na ordem: genero, etnia, orientacao, pcd, pais_maes. Cada bloco agrupa `null` e `'prefiro_nao_informar'` em `naoInformado`.
  - `function reconstruirHeadcountAtivoAoFimDe(dataFimIso: string, colaboradores: Array<Pick<ColaboradorMinimo,"data_admissao"|"data_encerramento"|"empresa_id">>, empresaFiltrada: string | null): number` — conta colaboradores admitidos até `dataFimIso` e sem encerramento até lá.
  - `function calcularTurnoverAnualizado(input: { ano: number; hojeIso: string; colaboradores: Array<Pick<ColaboradorMinimo,"data_admissao"|"data_encerramento"|"empresa_id">>; rescisoes: Array<RescisaoMinima & { empresa_id: string | null }>; empresaFiltrada: string | null }): number` — fórmula: `(rescisões YTD / headcountMédioYTD) × (12 / mesesDecorridos)`. HeadcountMédio = média aritmética do headcount ao fim de cada mês decorrido. Retorna fração (ex: 0.18 = 18%).
  - `function montarFatiasDeGenero(contagens: Record<string, number>): Array<{ chave: string; label: string; total: number }>` — mapeia enum pt-BR ("mulher_cis", "mulher_trans", "homem_cis", "homem_trans", "nao_binario", "outro") pros labels de UI com agrupamento visual "Mulher (cis + trans)", "Homem (cis + trans)", "Não-binário", "Outro". Para o tooltip detalhado, a implementação do componente consulta as contagens originais.

- [ ] **Step 1: Escrever testes falhos — arquivo `lib/rh/dashboard-agregacoes.test.ts`**

Testes obrigatórios (nomes + assertions):

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  agregarMovimentoMensal,
  agregarComposicao,
  agregarDiversidade,
  reconstruirHeadcountAtivoAoFimDe,
  calcularTurnoverAnualizado,
  montarFatiasDeGenero,
} from "./dashboard-agregacoes";

test("movimento: contratações agrupam por mês de data_admissao", () => { /* 3 colabs admitidos em jan, 1 em mar, 0 rescisão; espera mes 1 = {2,0}... */ });
test("movimento: rescisões agrupam por mês de data_rescisao", () => {});
test("movimento: filtro de empresa restringe os dois lados", () => {});
test("composição: colaborador sem empresa_id cai em 'Sem empresa'", () => {});
test("composição: máximo 8 fatias, resto agregado em 'Outros'", () => {});
test("diversidade: null + 'prefiro_nao_informar' viram naoInformado", () => {});
test("diversidade: PCD 'sim' e 'nao' aparecem separados; 'prefiro_nao_informar' é naoInformado", () => {});
test("diversidade: possui_filhos true/false mapeia corretamente, null é naoInformado", () => {});
test("headcount ao fim de: contabiliza admitidos até a data e exclui encerrados antes dela", () => {});
test("headcount ao fim de: colaborador sem alocação ainda conta se empresaFiltrada é null", () => {});
test("turnover: 10 rescisões em 6 meses com headcount médio 200 → ~10% anualizado", () => {
  // (10 / 200) × (12 / 6) = 0.1
  const r = calcularTurnoverAnualizado({
    ano: 2026,
    hojeIso: "2026-06-30",
    colaboradores: [/* 200 ativos no período, simplificado */],
    rescisoes: [/* 10 */],
    empresaFiltrada: null,
  });
  assert.ok(Math.abs(r - 0.1) < 0.01);
});
test("review focus #1: colaborador sem alocação cai em 'Sem empresa' e NÃO some do headcount", () => {});
test("review focus #3: rescisão no mês N reduz headcount do mês N+1 no turnover", () => {});
test("review focus #4: diversidade com 'prefiro_nao_informar' + null agrupam em naoInformado", () => {});
test("review focus #5: empresaFiltrada afeta movimento, mas agregarDiversidade NÃO aceita esse filtro", () => {
  // (checar assinatura: agregarDiversidade não tem parâmetro empresaFiltrada)
});
test("fatias de gênero: agrupa cis+trans no label visual mas preserva contagens detalhadas", () => {});
```

- [ ] **Step 2: Rodar `node --import tsx --test lib/rh/dashboard-agregacoes.test.ts` e confirmar FAIL por módulo**

- [ ] **Step 3: Implementar `lib/rh/dashboard-agregacoes.ts`**

Todas as assinaturas e assertions acima definem o comportamento. Observações onde a implementação tem escolha:
- `empresaFiltrada` é aplicado nos inputs (movimento, headcount, turnover). Ignorado em diversidade.
- Datas em string ISO `YYYY-MM-DD`; comparação lexicográfica serve.
- Para turnover, meses decorridos = número de meses completos entre `jan-01` e `hojeIso` arredondado p/ cima (dez./2026 com hoje em jul. → 7).

- [ ] **Step 4: Rodar testes e confirmar PASS**

Run: `node --import tsx --test lib/rh/dashboard-agregacoes.test.ts`

- [ ] **Step 5: Rodar `npm run typecheck`**

Expected: limpo.

- [ ] **Step 6: Commit**

```bash
git add lib/rh/dashboard-agregacoes.ts lib/rh/dashboard-agregacoes.test.ts
git commit -m "feat(rh/dashboard): agregações puras — movimento, composição, diversidade, turnover"
```

---

### Task 3: Agregação de folha — mês × tipo (bruto e líquido)

**Files:**
- Create: `lib/rh/dashboard-folha.ts`
- Test: `lib/rh/dashboard-folha.test.ts`

**Interfaces:**
- Consumes: `formatarBRLAbreviado` da Task 1 (não usado aqui — formato fica no componente).
- Produces:
  - `type TipoFolha = 'salario' | 'ferias' | 'decimo_terceiro' | 'rescisao'`
  - `type FolhaLinhaMensal = { mes: number; tipo: TipoFolha; bruto: number; liquido: number }`
  - `type FolhaBrutaLinhaEntrada = { competencia_mes: number; competencia_ano: number; tipo: string; salario_base: number; desconto_beneficios: number; colaborador_empresa_id: string | null }`
  - `function tipoFolhaCanônico(tipoBanco: string): TipoFolha | null` — mapeia `'salario'→'salario'`; `'ferias'→'ferias'`; `'decimo_terceiro_1a_parcela'|'decimo_terceiro_2a_parcela'|'decimo_terceiro_adiantamento'→'decimo_terceiro'`; `'rescisao'→'rescisao'`; demais → `null` (ignora).
  - `function agregarFolhaMensal(linhas: FolhaBrutaLinhaEntrada[], ano: number, empresaFiltrada: string | null): FolhaLinhaMensal[]` — retorna uma linha por `(mes, tipo)` com valores presentes (não emite zeros). `bruto = sum(salario_base)`, `liquido = sum(salario_base − desconto_beneficios)`.
  - `function somarFolhaPorMes(linhas: FolhaLinhaMensal[], tiposAtivos: Set<TipoFolha>): Array<{ mes: number; bruto: number; liquido: number }>` — usado pelos toggles do gráfico; retorna sempre 12 posições (`mes 1..12`), zero quando não há dado.
  - `function totalDoMes(linhas: FolhaLinhaMensal[], mes: number, tiposAtivos: Set<TipoFolha>): { bruto: number; liquido: number }`
  - `function deltaPercentualMesVsMes(linhas: FolhaLinhaMensal[], mes: number): { bruto: { atual: number; anterior: number }; liquido: { atual: number; anterior: number } }` — mês anterior do mesmo ano; se `mes = 1`, anterior é zero (não compara entre anos nesse V1).

Ajuste de benefícios (ADR 174): a view `vw_dre_despesa_pessoal_ajustada_mensal` entra numa função separada, abaixo.

- `type AjusteBeneficio = { ano: number; mes: number; valor_dre_pessoal_ajuste: number }`
- `function aplicarAjusteBeneficios(linhasMensais: FolhaLinhaMensal[], ajustes: AjusteBeneficio[]): FolhaLinhaMensal[]` — soma `valor_dre_pessoal_ajuste` no `bruto` da linha `tipo='salario'` do mesmo mês (parte-colaborador do benefício é pessoal ajustado). Líquido não muda (desconto já foi aplicado no benefício).

- [ ] **Step 1: Escrever testes falhos — `lib/rh/dashboard-folha.test.ts`**

```ts
test("tipoFolhaCanônico: 13º 1ª e 2ª parcela e adiantamento viram 'decimo_terceiro'", () => {});
test("tipoFolhaCanônico: tipo desconhecido retorna null", () => {});
test("agregar: soma salario_base agrupado por (mes, tipo canônico)", () => {});
test("agregar: líquido = bruto − desconto_beneficios por linha, somado depois", () => {});
test("agregar: empresaFiltrada restringe por colaborador_empresa_id", () => {});
test("agregar: ano diferente é ignorado", () => {});
test("somarFolhaPorMes: retorna 12 posições inclusive meses zerados", () => {});
test("somarFolhaPorMes: desmarcar '13º' zera dezembro quando só havia 13º", () => {});
test("totalDoMes: filtra por tiposAtivos", () => {});
test("deltaPercentualMesVsMes: mês 1 compara com anterior=0", () => {});
test("aplicarAjusteBeneficios: soma o ajuste no bruto do salário, não no líquido", () => {});
test("review focus #2: dezembro com salario + 13º consolida bruto nos KPIs (badges só mexem no gráfico)", () => {
  // valida que totalDoMes com todos os tipos ativos = salario + ferias + 13º + rescisao
});
```

- [ ] **Step 2: Rodar testes — FAIL por módulo**

- [ ] **Step 3: Implementar `lib/rh/dashboard-folha.ts`**

- [ ] **Step 4: Rodar testes — PASS**

- [ ] **Step 5: Rodar `npm run typecheck`**

- [ ] **Step 6: Commit**

```bash
git add lib/rh/dashboard-folha.ts lib/rh/dashboard-folha.test.ts
git commit -m "feat(rh/dashboard): agregação mensal de folha por tipo (ADR 174 aplicado)"
```

---

### Task 4: `carregarEmpresaDominantePorColaborador` + queries do dashboard

**Files:**
- Create: `lib/rh/empresa-dominante.ts`
- Create: `app/(app)/rh/dashboard/queries.ts`

**Interfaces:**
- Consumes: Task 2 (agregadores), Task 3 (folha), `carregarRegionalDominantePorColaborador` de `lib/ferias/alocacao-dominante.ts`.
- Produces:
  - `function carregarEmpresaDominantePorColaborador(supabase, tenantId): Promise<Map<string, { id: string; nome: string } | null>>` — mesma estratégia da função irmã; dominância calculada em `percentual_empresa` consolidado por (colab, empresa); itens com `usa_rateio_empresa = true` participam da agregação de empresa (ao contrário da regional, onde eram pulados) porque cada item de alocação já carrega a empresa, mesmo quando o rateio das regionais é implícito. Empate alfabético.
  - `type DashboardDados = { kpis: DashboardKPIs; movimento: MovimentoMensal[]; composicao: { porEmpresa, porRegional, porArea }; folha: FolhaLinhaMensal[]; diversidade: DiversidadeBloco[]; empresas: Array<{ id: string; nome: string }>; ano: number; empresaFiltrada: string | null }`
  - `type DashboardKPIs = { headcountAtivo: { atual: number; delta: number }; contratacoesMes: { atual: number; ytd: number }; rescisoesMes: { atual: number; ytd: number }; turnoverAnualizado: number; folhaBrutaMes: { atual: number; delta: number }; folhaLiquidaMes: { atual: number; delta: number } }`
  - `async function carregarDashboard(supabase, tenantId: string, ano: number, empresaFiltrada: string | null): Promise<DashboardDados>` — orquestra `Promise.all` dos 8 sub-selects e chama os agregadores.

Sub-selects (todos em paralelo):
1. `colaboradores` (status, data_admissao, data_encerramento, area, genero_identidade, etnia, orientacao_sexual, pcd, possui_filhos) — filtra `tenant_id`.
2. `rescisoes` (colaborador_id, data_rescisao) — filtra `tenant_id` e `data_rescisao >= '${ano}-01-01' AND < '${ano+1}-01-01'`.
3. `folhas_pagamento` (colaborador_id, competencia_ano, competencia_mes, tipo, salario_base, desconto_beneficios) — filtra `tenant_id`, `competencia_ano = ano`, `status IN ('enviada','aprovada','paga')`, `tipo` nos canônicos.
4. `vw_dre_despesa_pessoal_ajustada_mensal` (ano, mes, valor_dre_pessoal_ajuste) — filtra `ano = ano`.
5. `empresas` (id, razao_social ou nome_fantasia) — filtra `tenant_id`, `ativo = true` → monta select de filtro.
6. `regionais` (id, nome) — filtra `tenant_id`, `ativo = true` → monta labels.
7. `carregarRegionalDominantePorColaborador(supabase, tenantId)` — reutiliza.
8. `carregarEmpresaDominantePorColaborador(supabase, tenantId)` — nova.

Depois do `await Promise.all`, anexa `empresa_id` e `regional_id` dominantes a cada colaborador (via `Map.get`), aplica filtro `empresaFiltrada` e invoca os agregadores da Task 2/3.

- [ ] **Step 1: Escrever o shape e stubs (sem teste unitário — essa task é orquestração; integração validada na Task 5)**

Skip tests aqui; o shape é verificado pelo typecheck e pelas Tasks seguintes.

- [ ] **Step 2: Implementar `lib/rh/empresa-dominante.ts`**

Espelha `lib/ferias/alocacao-dominante.ts`, mas agrega por empresa. Não exclui `usa_rateio_empresa = true` — o `empresa_id` está no próprio item.

- [ ] **Step 3: Implementar `app/(app)/rh/dashboard/queries.ts` com `carregarDashboard`**

Promise.all dos 8 selects; pós-processamento conforme descrito.

- [ ] **Step 4: Rodar `npm run typecheck`**

Expected: limpo.

- [ ] **Step 5: Commit**

```bash
git add lib/rh/empresa-dominante.ts "app/(app)/rh/dashboard/queries.ts"
git commit -m "feat(rh/dashboard): empresa dominante + orquestração carregarDashboard"
```

---

### Task 5: Página server component — KPIs + layout

**Files:**
- Create: `app/(app)/rh/dashboard/page.tsx`
- Create: `app/(app)/rh/dashboard/kpis.tsx` (server component, mesmo arquivo serve)
- Create: `app/(app)/rh/dashboard/filtros.tsx` (client component)

**Interfaces:**
- Consumes: `requireSession`, `createClient`, `carregarDashboard`, `formatarBRLAbreviado`, `formatarDelta`, `PageHeader`.
- Produces: rota pública `/rh/dashboard`.

- [ ] **Step 1: Implementar `app/(app)/rh/dashboard/page.tsx`**

Esqueleto:

```tsx
export const dynamic = "force-dynamic";
export default async function PeopleDashboardPage({ searchParams }: { searchParams: { ano?: string; empresa?: string } }) {
  const session = await requireSession();
  if (!["administrador","rh","financeiro"].includes(session.activeRole)) {
    redirect("/home?reason=sem_permissao_rh");
  }
  const supabase = createClient();
  const ano = Number(searchParams.ano) || new Date().getFullYear();
  const empresaFiltrada = searchParams.empresa ?? null;
  const dados = await carregarDashboard(supabase, session.activeTenant.id, ano, empresaFiltrada);
  // PageHeader + Filtros (client) + KPIs + Seções
}
```

KPI grid 3x2 (replicando o visual de `FinanceiroCard`). Seções com título em caps + pill California.

- [ ] **Step 2: Implementar `app/(app)/rh/dashboard/filtros.tsx` (client)**

`"use client"`. Dois `<select>` (ou shadcn `Select`) — Ano (últimos 3 anos + atual) e Empresa (`Todas` + lista vinda do server). `onChange` dispara `router.push("/rh/dashboard?ano=...&empresa=...")`.

- [ ] **Step 3: Rodar `npm run build`**

Expected: build limpo, rota aparece no output.

- [ ] **Step 4: Testar manualmente — abrir `/rh/dashboard` no `next dev`**

Verificar: PageHeader renderiza, 6 KPIs renderizam com números, filtros mudam URL e recarregam. Trocar o filtro de empresa restringe os KPIs; trocar o filtro de ano muda contratações YTD / rescisões YTD / turnover.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/rh/dashboard/"
git commit -m "feat(rh/dashboard): página + filtros + KPIs"
```

---

### Task 6: Gráfico de Movimento mês a mês (barras)

**Files:**
- Create: `app/(app)/rh/dashboard/grafico-movimento.tsx` (client)
- Modify: `app/(app)/rh/dashboard/page.tsx` (inserir seção)

**Interfaces:**
- Consumes: `MovimentoMensal[]` da Task 4.
- Produces: `<GraficoMovimento data={...} />`.

- [ ] **Step 1: Implementar `grafico-movimento.tsx`**

```tsx
"use client";
import dynamic from "next/dynamic";
const BarChart = dynamic(() => import("recharts").then(m => m.BarChart), { ssr: false });
// ... Bar, XAxis, YAxis, Tooltip, Legend também dinâmicos OU importar { ResponsiveContainer, Bar, XAxis, ... } estaticamente e dinamizar só o componente wrapper.
```

Preferência: criar um wrapper que importa tudo de recharts e exportar com `dynamic(() => import("./grafico-movimento-chart"), { ssr: false })` — mais limpo que dinamizar primitivo por primitivo.

Barras agrupadas (`<Bar dataKey="contratacoes" />`, `<Bar dataKey="rescisoes" />`). Cor contratações = verde do planejado (consultar `app/(app)/_planilha/blocos.ts` e usar o hex ou a classe Tailwind). Cor rescisões = grafite. Tooltip custom em pt-BR ("Contratações: 5 · Rescisões: 2").

- [ ] **Step 2: Inserir `<GraficoMovimento>` no `page.tsx` abaixo dos KPIs**

Título "MOVIMENTO {ano}" com pill.

- [ ] **Step 3: Build + smoke manual**

Trocar ano no filtro, conferir que o gráfico atualiza. Abrir Network tab e confirmar que a rota não carrega `recharts` no First Load JS (está em chunk dinâmico).

- [ ] **Step 4: Commit**

```bash
git add "app/(app)/rh/dashboard/grafico-movimento.tsx" "app/(app)/rh/dashboard/page.tsx"
git commit -m "feat(rh/dashboard): grafico de movimento mes a mes"
```

---

### Task 7: Donuts de Composição (empresa, regional, área)

**Files:**
- Create: `app/(app)/rh/dashboard/donut-composicao.tsx` (client, genérico)
- Modify: `app/(app)/rh/dashboard/page.tsx`

**Interfaces:**
- Consumes: `ComposicaoItem[]` da Task 4.
- Produces: `<DonutComposicao titulo={...} dados={...} total={...} />`.

- [ ] **Step 1: Implementar componente genérico**

Recharts `PieChart` com `innerRadius` grande (donut). Legenda à direita: nome · N · percentual. Fatia "Outros" sempre em cinza.

Paleta: 8 cores com california-red na mais relevante, grafite na segunda, azul/sky na terceira, verde na quarta, etc. Consultar `app/(app)/_planilha/blocos.ts` pra reaproveitar.

- [ ] **Step 2: Inserir 3 instâncias em `page.tsx` em grid 3 colunas**

- [ ] **Step 3: Build + smoke**

Trocar filtro de empresa e conferir que donut "Por empresa" some ou mostra só uma fatia (quando filtro = empresa específica).

- [ ] **Step 4: Commit**

```bash
git add "app/(app)/rh/dashboard/donut-composicao.tsx" "app/(app)/rh/dashboard/page.tsx"
git commit -m "feat(rh/dashboard): donuts de composicao (empresa, regional, area)"
```

---

### Task 8: Gráfico de Custo + badges toggle

**Files:**
- Create: `app/(app)/rh/dashboard/grafico-custo.tsx` (client)
- Modify: `app/(app)/rh/dashboard/page.tsx`

**Interfaces:**
- Consumes: `FolhaLinhaMensal[]` da Task 3. Usa `somarFolhaPorMes` com `tiposAtivos` client-side.
- Produces: `<GraficoCusto linhas={...} />`.

- [ ] **Step 1: Implementar componente**

`"use client"`. `useState<Set<TipoFolha>>(new Set(['salario','ferias','decimo_terceiro','rescisao']))`.

Badges: 4 pills clicáveis acima do gráfico. Ativo = `bg-california-red/10 text-california-red border-california-red/30`; inativo = `bg-muted text-muted-foreground border-border`.

```tsx
const dados = somarFolhaPorMes(linhas, tiposAtivos); // array de 12 posições
```

LineChart com 2 linhas: Bruto (california-red) e Líquido (grafite). Tooltip mostra `formatarBRLCompleto`.

- [ ] **Step 2: Inserir no `page.tsx`**

Título "CUSTO DA FOLHA".

- [ ] **Step 3: Build + smoke**

Clicar nas badges e conferir que as linhas recalculam sem refetch. Desligar tudo deve mostrar linha em zero. Em dezembro com 13º ligado, a linha sobe visivelmente.

- [ ] **Step 4: Commit**

```bash
git add "app/(app)/rh/dashboard/grafico-custo.tsx" "app/(app)/rh/dashboard/page.tsx"
git commit -m "feat(rh/dashboard): grafico de custo da folha com badges toggle"
```

---

### Task 9: Seção de Diversidade

**Files:**
- Create: `app/(app)/rh/dashboard/secao-diversidade.tsx` (client — reaproveita o `DonutComposicao` + variante de barra)
- Create: `app/(app)/rh/dashboard/barra-horizontal.tsx` (client)
- Modify: `app/(app)/rh/dashboard/page.tsx`

**Interfaces:**
- Consumes: `DiversidadeBloco[]` da Task 2.
- Produces: `<SecaoDiversidade blocos={...} totalAtivos={...} />`.

- [ ] **Step 1: Implementar `barra-horizontal.tsx`** (para PCD e Pais/Mães — 3 segmentos)

CSS puro, sem recharts. Barra única com 3 segmentos (`sim`, `não`, `não informado`) de largura proporcional. Legenda embaixo: `Sim 42 · Não 165 · Não informado 12`.

- [ ] **Step 2: Implementar `secao-diversidade.tsx`**

Grid 2x3. 4 donuts (gênero, etnia, orientação, PCD) + 1 barra (pais/mães) + 1 card de "cobertura" com `% dos ativos que preencheram pelo menos 3 das 5 dimensões`.

Rodapé fino: "Dados autodeclarados. 'Não informado' cobre quem não respondeu ou marcou 'prefiro não informar'."

Palette da fatia "Não informado" sempre cinza claro (consistente em todos os blocos).

- [ ] **Step 3: Inserir no `page.tsx` como última seção**

- [ ] **Step 4: Build + smoke**

Conferir: números batem com `SELECT COUNT(*) FROM colaboradores WHERE status='ativo' GROUP BY genero_identidade`. Filtro de empresa NÃO deve afetar essa seção (Diversidade é global).

- [ ] **Step 5: Rodar `npm run typecheck` e `npm run lint` finais**

Expected: ambos limpos.

- [ ] **Step 6: Commit**

```bash
git add "app/(app)/rh/dashboard/"
git commit -m "feat(rh/dashboard): secao de diversidade (genero, etnia, orientacao, pcd, pais)"
```

---

## Self-review

- **Cobertura da spec:**
  - 6 KPIs → Task 5 (via Task 4 orquestração + Task 2/3 agregação).
  - Movimento mensal → Task 6, lógica Task 2.
  - Composição 3 donuts → Task 7, lógica Task 2 + Task 4 (dominâncias).
  - Custo com badges → Task 8, lógica Task 3.
  - Diversidade → Task 9, lógica Task 2.
  - Filtro Ano/Empresa → Task 5.
  - Card de entrada em `/rh` → Task 1.
  - `recharts` instalado → Task 1.
  - Helper de moeda → Task 1.
  - ADR 174 (ajuste de benefícios) → Task 3, `aplicarAjusteBeneficios`.
  - CLT junto com PJ (sem filtrar origem) → Task 3 descreve explicitamente.
  - Floor de privacidade < 5 → V1 não cruza diversidade por empresa/regional, então não aplica (documentado no spec).

- **Consistência de tipos:** `TipoFolha` definido na Task 3 e usado na Task 8. `DiversidadeBloco` definido na Task 2 e consumido na Task 9. `ComposicaoItem` idem. `MovimentoMensal` idem. Nomes de função sem divergência entre tasks.

- **Review Focus:** 5 itens listados, 4 pinados em tests da Task 2, 1 na Task 3 (cenário dezembro com 13º).

- **Proporção:** plano cobre 9 tasks numa feature multi-seção com testes unitários onde faz sentido (lógica pura); componentes client são verificados por build + smoke manual (padrão da casa — não há setup de testing-library). Dentro do esperado.

---

## Próximo passo

**Plan complete and saved to `docs/superpowers/plans/2026-12-08-people-dashboard.md`.** Please review the plan. Which execution approach would you prefer?

- **Subagent-driven** — A fresh subagent implements each task and a fresh reviewer checks it before the next one starts, then a whole-branch review at the end. Most thorough; costs a fresh context per task and per review.
- **Native** — I implement every task myself in this session, the way this harness runs work, then one fresh reviewer on the most capable model checks the whole branch. Cheapest and fastest; no independent review until the end.

**For this plan I recommend Native**, because as tasks dependem umas das outras via interfaces bem definidas (Task 4 precisa das Tasks 2 e 3, Tasks 5-9 precisam da 4), são 9 tasks sequenciais com pouco risco por task isolada (lógica pura testada + componentes de UI sem mudança de contrato), e um bug no dashboard tem blast radius baixo (tela nova, não mexe em fluxo transacional). Does the plan capture what you want, and which approach should we use?
