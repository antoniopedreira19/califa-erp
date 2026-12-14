# Títulos de folha tipados em Contas a Pagar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o badge único `FOLHA` por 5 badges tipados (`SALÁRIO`, `13°`, `FÉRIAS`, `ABONO`, `RESCISÃO`) e reescrever a descrição do título de folha por categoria, nas duas abas de `/financeiro/contas-a-pagar` e no backfill dos títulos em aberto.

**Architecture:** Função pura `descricaoDoTituloDeFolha` em `lib/financeiro/retencao-da-folha.ts` é a fonte única. `aprovarFolha` chama ela na gravação. Query de títulos ganha embed em `folhas_pagamento` com os campos derivadores do `folha_tipo`. Badge é resolvido no cliente via `etiquetaDaFolha(folha_tipo)` em `linhas-da-aba.ts`. Backfill replica a função em plpgsql, atualiza `contas_avulsas.descricao` e grava `contas_avulsas_historico`.

**Tech Stack:** Next.js App Router, React, TypeScript, Supabase Postgres, Tailwind, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-14-titulos-folha-tipados-design.md`

## Global Constraints

- **Vocabulário dos tipos** reusa literais do enum `folhas_pagamento`: `salario | ferias_usufruto | ferias_abono | rescisao | decimo_terceiro_1a_parcela | decimo_terceiro_2a_parcela | decimo_terceiro_adiantamento`. Zero tradução cliente↔banco.
- **Separador** em descrições é `·` (U+00B7, não hífen).
- **Formatação**: competência `MM/AAAA` (quatro dígitos no ano), datas `DD/MM/AAAA`, dias `30d` (sem espaço antes do `d`), período aquisitivo `YYYY/YYYY`.
- **VÍNCULO**: `pj`/`mei`/`clt_recibo`+origem=california → `PJ`; `clt`/`clt_recibo`+origem=contabilidade → `CLT`; `estagio` → `ESTÁGIO`; `socio` → `SÓCIO`. MEI colapsa em PJ.
- **Fluxo do banco** (CLAUDE.md § "O fluxo do MCP"): migrations aplicadas via MCP, RLS/GRANT conferidos depois, migration comentada no topo.
- **Backfill** lê `contas_avulsas.status = 'aprovada'` com `folha_id IS NOT NULL`. Confirmado em 2026-12-14 que `aprovada` é o único status "em aberto" para folha (3 linhas); `baixada` (371) e inexistente `cancelada` ficam de fora.
- **Dados pessoais** em migration/teste: só placeholders (`COLABORADOR NNN EXEMPLO`), nunca nome real.
- **Tom `indigo` novo** adicionado em `TomDaEtiqueta` E em `TOM_DA_ETIQUETA` — não esquecer o type union em `lib/financeiro/planilha-de-titulos.ts:106-116`.

## Review Focus

Entradas que o spec deixa implícitas e cujo mau tratamento mais machuca:

1. **Rescisão sem `data_rescisao`** (registro migrado antigo): a descrição não pode explodir. Fallback: `Rescisão · 11/2026 · PJ · Nome` (cai pra competência). Pinado no Task 2.
2. **Férias com `dias = 0` ou `NULL`** no lançamento (abono "zerado" importado): omite o `Nd`. Fallback: `Férias 2025/2026 · PJ · Nome`. Pinado no Task 2.
3. **Backfill idempotente**: reexecutar a migration não duplica linha em `contas_avulsas_historico` — o `UPDATE` só dispara quando `descricao_nova != descricao_atual`. Pinado no Task 6.
4. **13° adiantamento sem `data`** no registro (`decimo_terceiro_adiantamentos.data IS NULL`): fallback usa competência. Pinado no Task 2.
5. **Rateio multi-empresa sem `nome_fantasia`** cadastrado (raro): sufixo some graciosamente em vez de sair `· null`. Pinado no Task 2.

---

## File Structure

**Criar:**
- `supabase/migrations/20261214990001_backfill_descricao_folha_em_aberto.sql`

**Modificar:**
- `lib/financeiro/planilha-de-titulos.ts` — adicionar `"indigo"` em `TomDaEtiqueta`
- `components/financeiro/planilha-de-titulos/planilha.tsx:61-72` — adicionar linha `indigo` em `TOM_DA_ETIQUETA`
- `lib/financeiro/retencao-da-folha.ts` — adicionar `DadosDaDescricaoDaFolha` + `descricaoDoTituloDeFolha`
- `lib/financeiro/retencao-da-folha.test.ts` — bloco `describe("descricaoDoTituloDeFolha")`
- `app/(app)/financeiro/conciliacao/linhas-da-aba.ts:192-200` — remover `folha` do mapa estático; adicionar `etiquetaDaFolha()`; usar em `linhaAPagar` (linha 269)
- `app/(app)/financeiro/contas-a-pagar/dados-dos-titulos.ts:117-127` — expandir `SELECT_AVULSA_A_PAGAR` com embed de `folhas_pagamento`
- `app/(app)/financeiro/contas-a-pagar/dados-dos-titulos.ts:720-828` — popular `folha_tipo` nas linhas de avulsa com `folha_id`
- `app/(app)/financeiro/contas-a-pagar/titulos-pagar-list.tsx:117` — adicionar campo `folha_tipo` em `TituloRow`
- `app/(app)/financeiro/contas-a-pagar/actions-folhas.ts:685-764` — substituir ternário inline por `descricaoDoTituloDeFolha`, buscar contexto via consultas adicionais
- `app/(app)/financeiro/contas-a-pagar/people-list.tsx:38-103` — atualizar badges da aba People pros 5 novos

---

## Task 1: Paleta + `etiquetaDaFolha`

**Files:**
- Modify: `lib/financeiro/planilha-de-titulos.ts:106-116`
- Modify: `components/financeiro/planilha-de-titulos/planilha.tsx:61-72`
- Modify: `app/(app)/financeiro/conciliacao/linhas-da-aba.ts:192-200, 267-269`
- Test: `app/(app)/financeiro/conciliacao/linhas-da-aba.test.ts` (criar se não existe)

**Interfaces:**
- Produces:
  - `type FolhaTipoBadge = "salario" | "ferias_usufruto" | "ferias_abono" | "rescisao" | "decimo_terceiro_1a_parcela" | "decimo_terceiro_2a_parcela" | "decimo_terceiro_adiantamento"` (exportado de `linhas-da-aba.ts`)
  - `function etiquetaDaFolha(tipo: FolhaTipoBadge): { texto: string; tom: TomDaEtiqueta }` (exportado de `linhas-da-aba.ts`)
  - `TomDaEtiqueta` ganha `"indigo"` como valor possível
  - `TOM_DA_ETIQUETA.indigo = "border-indigo-200 bg-indigo-50 text-indigo-700"`

- [ ] **Step 1: Escrever teste em `linhas-da-aba.test.ts`**

```ts
import { etiquetaDaFolha, type FolhaTipoBadge } from "./linhas-da-aba";

describe("etiquetaDaFolha", () => {
  it.each<[FolhaTipoBadge, string, string]>([
    ["salario", "SALÁRIO", "rosa"],
    ["decimo_terceiro_adiantamento", "13°", "ceu"],
    ["decimo_terceiro_1a_parcela", "13°", "ceu"],
    ["decimo_terceiro_2a_parcela", "13°", "ceu"],
    ["ferias_usufruto", "FÉRIAS", "verde"],
    ["ferias_abono", "ABONO", "indigo"],
    ["rescisao", "RESCISÃO", "vermelho"],
  ])("mapeia %s para %s/%s", (tipo, texto, tom) => {
    expect(etiquetaDaFolha(tipo)).toEqual({ texto, tom });
  });
});
```

- [ ] **Step 2: Rodar o teste e verificar falha**

Run: `pnpm vitest run app/(app)/financeiro/conciliacao/linhas-da-aba.test.ts`
Expected: FAIL com "etiquetaDaFolha is not exported" ou similar.

- [ ] **Step 3: Adicionar `"indigo"` no type union em `lib/financeiro/planilha-de-titulos.ts:106-116`**

- [ ] **Step 4: Adicionar entrada `indigo: "border-indigo-200 bg-indigo-50 text-indigo-700"` em `TOM_DA_ETIQUETA` em `components/financeiro/planilha-de-titulos/planilha.tsx:61-72`**

- [ ] **Step 5: Em `linhas-da-aba.ts`, exportar `FolhaTipoBadge` e `etiquetaDaFolha(tipo)`**

A função retorna um `{ texto, tom }` segundo a tabela do teste. Remover a chave `folha` de `ETIQUETA_A_PAGAR` (ela fica dinâmica) e atualizar `linhaAPagar` (linha ~269) para chamar `etiquetaDaFolha(t.folha_tipo)` quando `t.origem === "folha"`. O campo `t.folha_tipo` ainda não existe — usar `(t as any).folha_tipo` temporariamente OU deixar comentário `TODO Task 4`; o compilador vai apontar.

- [ ] **Step 6: Rodar o teste e verificar sucesso**

Run: `pnpm vitest run app/(app)/financeiro/conciliacao/linhas-da-aba.test.ts`
Expected: PASS.

- [ ] **Step 7: Rodar `pnpm tsc --noEmit`**

Expected: um erro apontando `folha_tipo` ausente em `TituloRow` — esperado, Task 4 resolve. Anotar e seguir.

- [ ] **Step 8: Commit**

```bash
git add lib/financeiro/planilha-de-titulos.ts components/financeiro/planilha-de-titulos/planilha.tsx app/\(app\)/financeiro/conciliacao/linhas-da-aba.ts app/\(app\)/financeiro/conciliacao/linhas-da-aba.test.ts
git commit -m "feat(financeiro/titulos): paleta de 5 badges da folha + indigo

5 badges tipados (SALÁRIO/13°/FÉRIAS/ABONO/RESCISÃO) resolvidos via
etiquetaDaFolha(tipo) em vez do FOLHA único. Adiciona tom indigo pro
badge de ABONO (os 10 tons existentes não cobriam distinção com os
outros 7 já em uso na lista). Task 4 liga o campo folha_tipo."
```

---

## Task 2: Função pura `descricaoDoTituloDeFolha`

**Files:**
- Modify: `lib/financeiro/retencao-da-folha.ts`
- Modify: `lib/financeiro/retencao-da-folha.test.ts`

**Interfaces:**
- Consumes: `TipoContratacao`, `FolhaOrigem` (já em `@/lib/types`).
- Produces:
  - `interface DadosDaDescricaoDaFolha { ... }` (exportada)
  - `function descricaoDoTituloDeFolha(d: DadosDaDescricaoDaFolha): string` (exportada)
  - `function vinculoLabel(tipo: TipoContratacao, origem: FolhaOrigem): string` (exportada, usada pelos testes e pela função principal)

- [ ] **Step 1: Escrever testes em `retencao-da-folha.test.ts`**

```ts
describe("descricaoDoTituloDeFolha", () => {
  const base = {
    competencia_ano: 2026, competencia_mes: 11,
    colaborador_nome: "Luis Felipe",
    rateio_tem_multiplas_empresas: false,
    nome_fantasia_empresa: null,
    dias_ferias: null, periodo_aquisitivo: null,
    data_adiantamento: null, data_rescisao: null,
    tipo_folha_ferias: null,
  } as const;

  it("salário PJ", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "salario",
      colaborador_tipo_contratacao: "pj", origem: "california",
    })).toBe("Salário 11/2026 · PJ · Luis Felipe");
  });

  it("salário MEI colapsa em PJ", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "salario",
      colaborador_tipo_contratacao: "mei", origem: "california",
    })).toBe("Salário 11/2026 · PJ · Luis Felipe");
  });

  it("salário CLT", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "salario",
      colaborador_tipo_contratacao: "clt", origem: "contabilidade",
    })).toBe("Salário 11/2026 · CLT · Luis Felipe");
  });

  it("salário ESTÁGIO", () => { /* ...estagio... → "Salário 11/2026 · ESTÁGIO · Luis Felipe" */ });
  it("salário SÓCIO", () => { /* ...socio... → "Salário 11/2026 · SÓCIO · Luis Felipe" */ });

  it("13° 1ª parcela", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "decimo_terceiro_1a_parcela",
      colaborador_tipo_contratacao: "pj", origem: "california",
    })).toBe("1ª parcela 13° · PJ · Luis Felipe");
  });

  it("13° 2ª parcela", () => { /* → "2ª parcela 13° · PJ · Luis Felipe" */ });

  it("13° Adiantamento com data", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "decimo_terceiro_adiantamento",
      colaborador_tipo_contratacao: "pj", origem: "california",
      data_adiantamento: "2026-06-15",
    })).toBe("Adiantamento 13° · PJ · Luis Felipe · 15/06/2026");
  });

  it("13° Adiantamento SEM data cai pra competência", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "decimo_terceiro_adiantamento",
      colaborador_tipo_contratacao: "pj", origem: "california",
    })).toBe("Adiantamento 13° 11/2026 · PJ · Luis Felipe");
  });

  it("Férias usufruto com dias e período", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "ferias", tipo_folha_ferias: "usufruto",
      colaborador_tipo_contratacao: "pj", origem: "california",
      dias_ferias: 30, periodo_aquisitivo: "2025/2026",
    })).toBe("Férias 30d 2025/2026 · PJ · Luis Felipe");
  });

  it("Férias sem dias omite o Nd", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "ferias", tipo_folha_ferias: "usufruto",
      colaborador_tipo_contratacao: "pj", origem: "california",
      dias_ferias: null, periodo_aquisitivo: "2025/2026",
    })).toBe("Férias 2025/2026 · PJ · Luis Felipe");
  });

  it("Abono com dias e período", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "ferias", tipo_folha_ferias: "abono",
      colaborador_tipo_contratacao: "pj", origem: "california",
      dias_ferias: 10, periodo_aquisitivo: "2025/2026",
    })).toBe("Abono 10d 2025/2026 · PJ · Luis Felipe");
  });

  it("Rescisão com data_rescisao", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "rescisao",
      colaborador_tipo_contratacao: "pj", origem: "california",
      data_rescisao: "2026-12-05",
    })).toBe("Rescisão · 05/12/2026 · PJ · Luis Felipe");
  });

  it("Rescisão sem data_rescisao cai pra competência", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "rescisao",
      colaborador_tipo_contratacao: "pj", origem: "california",
    })).toBe("Rescisão · 11/2026 · PJ · Luis Felipe");
  });

  it("Rateio multi-empresa sufixa nome fantasia", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "salario",
      colaborador_tipo_contratacao: "pj", origem: "california",
      rateio_tem_multiplas_empresas: true, nome_fantasia_empresa: "California",
    })).toBe("Salário 11/2026 · PJ · Luis Felipe · California");
  });

  it("Multi-empresa com nome_fantasia null omite sufixo", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "salario",
      colaborador_tipo_contratacao: "pj", origem: "california",
      rateio_tem_multiplas_empresas: true, nome_fantasia_empresa: null,
    })).toBe("Salário 11/2026 · PJ · Luis Felipe");
  });

  it("Nome com acento preservado", () => {
    expect(descricaoDoTituloDeFolha({
      ...base, tipo: "salario",
      colaborador_nome: "José da Conceição",
      colaborador_tipo_contratacao: "pj", origem: "california",
    })).toBe("Salário 11/2026 · PJ · José da Conceição");
  });
});
```

- [ ] **Step 2: Rodar os testes e verificar falha**

Run: `pnpm vitest run lib/financeiro/retencao-da-folha.test.ts -t "descricaoDoTituloDeFolha"`
Expected: FAIL com "descricaoDoTituloDeFolha is not exported".

- [ ] **Step 3: Implementar `vinculoLabel`, `DadosDaDescricaoDaFolha` e `descricaoDoTituloDeFolha` em `lib/financeiro/retencao-da-folha.ts`**

Interface com os campos listados em `Global Constraints` (ver seção "Templates de descrição" do design doc). `vinculoLabel(tipo, origem)` cobre o mapa de VÍNCULO, retornando string em maiúsculas. Função principal faz um `switch (tipo)` com os sete casos, aplicando fallbacks dos pontos 1, 2, 4, 5 do Review Focus. Sufixo multi-empresa é concatenado só quando `rateio_tem_multiplas_empresas && nome_fantasia_empresa`.

- [ ] **Step 4: Rodar os testes e verificar sucesso**

Run: `pnpm vitest run lib/financeiro/retencao-da-folha.test.ts`
Expected: PASS (todos, incluindo os anteriores de `subtipoCodigoParaContratacao`).

- [ ] **Step 5: Commit**

```bash
git add lib/financeiro/retencao-da-folha.ts lib/financeiro/retencao-da-folha.test.ts
git commit -m "feat(financeiro/folha): função pura descricaoDoTituloDeFolha

Monta a descrição do título de folha por tipo (salário, 13° x3,
férias/abono, rescisão), com fallbacks pra registros sem data e
sufixo opcional pra rateio multi-empresa. Testada em 14 casos.
Task 3 passa a consumir; Task 6 espelha em plpgsql pro backfill."
```

---

## Task 3: Consumir a função pura em `aprovarFolha`

**Files:**
- Modify: `app/(app)/financeiro/contas-a-pagar/actions-folhas.ts:685-764`

**Interfaces:**
- Consumes: `descricaoDoTituloDeFolha` do Task 2.

- [ ] **Step 1: Ler o trecho atual (`actions-folhas.ts:600-800`) pra confirmar formato do `folha`, variável `colab`, `alocacoesFinal`, `competencia`.**

- [ ] **Step 2: Adicionar buscas auxiliares antes do `for (grupos)`:**

  - `dias_ferias`, `periodo_aquisitivo` só se `folha.tipo === "ferias"` e `folha.lancamento_ferias_id`: consulta a `colaboradores_ferias_lancamentos` (`dias`, `dias_abono`) + embed `periodo:colaboradores_ferias_periodos(aquisitivo_inicio, aquisitivo_fim)`. Formata `periodo_aquisitivo` como `${ano_inicio}/${ano_fim}` com `aquisitivo_inicio.slice(0,4)` e `aquisitivo_fim.slice(0,4)`. Escolhe `dias_abono` se `tipo_folha_ferias === "abono"`, senão `dias`.
  - `data_rescisao` só se `folha.tipo === "rescisao"` e `folha.rescisao_id`: consulta a `rescisoes` (`data_rescisao`).
  - `data_adiantamento` só se `folha.tipo === "decimo_terceiro_adiantamento"`: já busca `adiantRow.data` no código atual (linhas 687-699). Reaproveitar.

- [ ] **Step 3: Substituir bloco de linhas 685-764 pela chamada à função pura, dentro do loop `for (grupos)`:**

  ```ts
  const descricaoConta = descricaoDoTituloDeFolha({
    tipo: folha.tipo,
    tipo_folha_ferias: folha.tipo_folha_ferias ?? null,
    competencia_ano: folha.competencia_ano,
    competencia_mes: folha.competencia_mes,
    colaborador_nome: colab.nome,
    colaborador_tipo_contratacao: colab.tipo_contratacao,
    origem: folha.origem,
    dias_ferias, periodo_aquisitivo,
    data_adiantamento, data_rescisao,
    rateio_tem_multiplas_empresas: grupos.length > 1,
    nome_fantasia_empresa: grupos.length > 1 ? nomeEmpresa.get(empresaId) ?? null : null,
  });
  ```

  Remover a variável `descricaoAdiantamento` e o ternário. Remover o `Folha ${competencia} ·` do template antigo.

- [ ] **Step 4: Rodar type-check e os testes que tocam `aprovarFolha` (se houver):**

Run: `pnpm tsc --noEmit && pnpm vitest run lib/financeiro/retencao-da-folha.test.ts app/\(app\)/financeiro/contas-a-pagar/`
Expected: PASS. (Pode continuar com o erro de `folha_tipo` em TituloRow do Task 1 — Task 4 resolve.)

- [ ] **Step 5: Teste manual: aprovar uma folha de salário PJ na sandbox e conferir que a `contas_avulsas.descricao` sai como `Salário MM/AAAA · PJ · Nome`.**

Via SQL MCP:
```sql
SELECT descricao FROM contas_avulsas
WHERE folha_id = '<id da folha aprovada>' ORDER BY created_at DESC LIMIT 5;
```

- [ ] **Step 6: Commit**

```bash
git add app/\(app\)/financeiro/contas-a-pagar/actions-folhas.ts
git commit -m "feat(financeiro/folha): aprovarFolha grava descrição tipada

Chama descricaoDoTituloDeFolha com contexto completo (dias de férias,
período aquisitivo, data de rescisão, data de adiantamento, nome da
empresa quando o rateio é multi-empresa). Novos títulos nascem com
o texto definitivo; títulos antigos em aberto ficam pro Task 6."
```

---

## Task 4: `SELECT_AVULSA_A_PAGAR` + `folha_tipo` em `TituloRow`

**Files:**
- Modify: `app/(app)/financeiro/contas-a-pagar/dados-dos-titulos.ts:117-127, 720-828`
- Modify: `app/(app)/financeiro/contas-a-pagar/titulos-pagar-list.tsx:117-260`

**Interfaces:**
- Consumes: `FolhaTipoBadge`, `etiquetaDaFolha` do Task 1.
- Produces: `TituloRow.folha_tipo: FolhaTipoBadge | null`.

- [ ] **Step 1: Expandir `SELECT_AVULSA_A_PAGAR` em `dados-dos-titulos.ts:117-127` adicionando o embed de `folhas_pagamento`**

Campos trazidos: `tipo`, `tipo_folha_ferias`. (Para o backfill e pro `aprovarFolha` já atualizado, não precisamos dos outros aqui — os textos já vieram gravados em `.descricao`. O embed aqui serve só para derivar o `folha_tipo` do badge.)

- [ ] **Step 2: Adicionar `folha_tipo: FolhaTipoBadge | null` em `TituloRow` em `titulos-pagar-list.tsx:117-260`**

Localizar o campo `folha_com_nf` (próximo linha 255) e colocar `folha_tipo` logo acima.

- [ ] **Step 3: Em `montarTitulosAPagar` (`dados-dos-titulos.ts:720-828`), popular `folha_tipo` no push da avulsa:**

```ts
folha_tipo: a.folha
  ? folhaTipoBadge(a.folha.tipo, a.folha.tipo_folha_ferias)
  : null,
```

Onde `folhaTipoBadge` é uma função local privada do mesmo arquivo:

```ts
function folhaTipoBadge(
  tipo: FolhaTipoEnum,
  tfferias: "usufruto" | "abono" | null,
): FolhaTipoBadge | null {
  if (tipo === "salario") return "salario";
  if (tipo === "ferias")  return tfferias === "abono" ? "ferias_abono" : "ferias_usufruto";
  if (tipo === "rescisao") return "rescisao";
  if (tipo === "decimo_terceiro_adiantamento") return "decimo_terceiro_adiantamento";
  if (tipo === "decimo_terceiro_1a_parcela")   return "decimo_terceiro_1a_parcela";
  if (tipo === "decimo_terceiro_2a_parcela")   return "decimo_terceiro_2a_parcela";
  return null;
}
```

Para os outros 4 laços (PP, desembolso, devolução de verba, fatura), sempre `folha_tipo: null`.

- [ ] **Step 4: Em `linhas-da-aba.ts`, confirmar que a chamada de Task 1 está ativa.** O `(t as any).folha_tipo` ou `TODO` deve virar `t.folha_tipo` agora.

- [ ] **Step 5: Rodar type-check e todos os testes de contas-a-pagar**

Run: `pnpm tsc --noEmit && pnpm vitest run app/\(app\)/financeiro/`
Expected: PASS (todos; os erros parciais de Task 1 somem agora).

- [ ] **Step 6: Teste visual local — rodar o app, abrir `/financeiro/contas-a-pagar?empresa=<x>` e conferir que os 5 badges diferentes aparecem na lista.**

- [ ] **Step 7: Commit**

```bash
git add app/\(app\)/financeiro/contas-a-pagar/dados-dos-titulos.ts app/\(app\)/financeiro/contas-a-pagar/titulos-pagar-list.tsx
git commit -m "feat(financeiro/titulos): badge tipado pra cada título de folha

SELECT_AVULSA_A_PAGAR embute folhas_pagamento(tipo, tipo_folha_ferias).
TituloRow ganha folha_tipo; linhaAPagar usa etiquetaDaFolha pro badge
colorido. FOLHA rosa único vira SALÁRIO rosa, 13° céu, FÉRIAS verde,
ABONO indigo e RESCISÃO vermelho na lista de Títulos a Pagar e na aba
Títulos da Conciliação."
```

---

## Task 5: Alinhar badges da aba People

**Files:**
- Modify: `app/(app)/financeiro/contas-a-pagar/people-list.tsx:38-103`

**Interfaces:**
- Consumes: `FolhaTipoBadge`, `etiquetaDaFolha` do Task 1.

- [ ] **Step 1: Mapear o vocabulário atual pros 5 badges novos**

Ler `people-list.tsx:38-103`. As chaves atuais são `folha_mensal`, `ferias_mes`, `rescisao`, `decimo_terceiro`. Novos badges:
- `folha_mensal` → `SALÁRIO` (rosa)
- `ferias_mes` com abono=0 → `FÉRIAS` (verde); com abono>0 → há dois títulos distintos (férias + abono)
- `rescisao` → `RESCISÃO` (vermelho)
- `decimo_terceiro` → `13°` (céu) nos três subtipos

- [ ] **Step 2: Substituir o `case` de cor e de texto do badge dentro do arquivo (linhas 86-108) pela chamada a `etiquetaDaFolha`**

Para itens da aba People que tenham tipo_folha_ferias separável (abono vs usufruto), derivar o FolhaTipoBadge de forma análoga ao Task 4 — reusar a mesma função `folhaTipoBadge` (exportá-la de `dados-dos-titulos.ts` ou colocá-la em `lib/financeiro/retencao-da-folha.ts` se for compartilhada).

- [ ] **Step 3: Rodar type-check e testes**

Run: `pnpm tsc --noEmit && pnpm vitest run app/\(app\)/financeiro/`
Expected: PASS.

- [ ] **Step 4: Teste visual — aba People mostra `SALÁRIO`/`13°`/`FÉRIAS`/`ABONO`/`RESCISÃO` com as mesmas cores da aba Títulos. Trocar de aba não deve alterar badge do mesmo título.**

- [ ] **Step 5: Commit**

```bash
git add app/\(app\)/financeiro/contas-a-pagar/people-list.tsx
git commit -m "feat(financeiro/people): aba People usa os 5 badges tipados

Vocabulário único na página /financeiro/contas-a-pagar: as abas de
Títulos e People mostram o mesmo badge pra mesma folha. Antes, a
aba People tinha cores e rótulos próprios (Folha azul vs FOLHA rosa
na Títulos), confundindo o financeiro ao trocar de aba."
```

---

## Task 6: Migration de backfill

**Files:**
- Create: `supabase/migrations/20261214990001_backfill_descricao_folha_em_aberto.sql`

**Interfaces:**
- Consumes: regra de texto da função pura do Task 2 — espelhada em plpgsql.

- [ ] **Step 1: Abrir migration e escrever cabeçalho + preview (dry-run)**

Cabeçalho comentado explicando: o quê (backfill de `contas_avulsas.descricao` pra folha em aberto), o porquê (Task 6 do plano 2026-12-14-titulos-folha-tipados), o escopo (status='aprovada' + folha_id IS NOT NULL — confirmado em 14/12 que são 3 linhas), e idempotência (só UPDATE se descricao_nova != descricao_atual).

Preview no topo (comentado):
```sql
-- Dry-run (rodar antes do apply pra ver o que vai mudar):
-- SELECT id, descricao AS antes, descricao_titulo_folha(id) AS depois
--   FROM contas_avulsas
--  WHERE folha_id IS NOT NULL
--    AND status = 'aprovada'
--    AND descricao IS DISTINCT FROM descricao_titulo_folha(id);
```

- [ ] **Step 2: Criar função plpgsql `descricao_titulo_folha(p_conta_avulsa_id uuid) returns text`**

Faz as mesmas junções que `aprovarFolha` precisa (folhas_pagamento + colaboradores + rescisoes + decimo_terceiro_adiantamentos + colaboradores_ferias_lancamentos + colaboradores_ferias_periodos + COUNT de empresas por folha_id para multi-empresa) e aplica a mesma regra de templates da função pura TS, nos 7 tipos, com os mesmos fallbacks dos pontos 1, 2, 4, 5 do Review Focus.

Implementar como uma sequência de `SELECT ... INTO ... FROM ...` + `CASE WHEN tipo = ...` + `RETURN format(...)`. Usar `to_char(data, 'DD/MM/YYYY')`, `to_char(data, 'MM/YYYY')`. Separador `·` (U+00B7) literal.

`SECURITY INVOKER`, `STABLE`, `LANGUAGE plpgsql`. `GRANT EXECUTE TO authenticated` (regra do CLAUDE.md).

- [ ] **Step 3: Escrever o UPDATE + INSERT de histórico**

```sql
WITH alvo AS (
  SELECT id, tenant_id, descricao AS antes, descricao_titulo_folha(id) AS depois
    FROM contas_avulsas
   WHERE folha_id IS NOT NULL AND status = 'aprovada'
),
atualizado AS (
  UPDATE contas_avulsas ca SET descricao = alvo.depois
    FROM alvo
   WHERE ca.id = alvo.id AND ca.descricao IS DISTINCT FROM alvo.depois
  RETURNING ca.id
)
INSERT INTO contas_avulsas_historico
  (tenant_id, conta_avulsa_id, campo_alterado, valor_anterior, valor_novo, alterado_por)
SELECT alvo.tenant_id, alvo.id, 'descricao', alvo.antes, alvo.depois, NULL
  FROM alvo JOIN atualizado USING (id);
```

- [ ] **Step 4: Aplicar via MCP `apply_migration`**

```ts
mcp__supabase__apply_migration({
  name: "20261214990001_backfill_descricao_folha_em_aberto",
  query: "<conteúdo>"
})
```

- [ ] **Step 5: Conferir pelo MCP que aplicou**

```sql
-- Função criada:
SELECT proname FROM pg_proc WHERE proname = 'descricao_titulo_folha';
-- Deve devolver 1 linha.

-- Descrições atualizadas (3 linhas em 14/12):
SELECT id, descricao FROM contas_avulsas
WHERE folha_id IS NOT NULL AND status = 'aprovada';
-- Deve mostrar os três títulos em aberto com o NOVO texto
-- (Salário ..., 1ª parcela ..., ou qual for o tipo deles hoje).

-- Histórico gravado:
SELECT conta_avulsa_id, valor_anterior, valor_novo, alterado_em
FROM contas_avulsas_historico
WHERE campo_alterado = 'descricao'
  AND alterado_em > now() - interval '5 minutes';
-- Deve mostrar uma linha por título atualizado.
```

- [ ] **Step 6: Idempotência — rodar a MESMA migration de novo (via MCP) e conferir que nenhuma linha nova entra em `contas_avulsas_historico`.**

- [ ] **Step 7: Commit da migration + atualizar `docs/HANDOFF.md` se existir seção pro dia**

```bash
git add supabase/migrations/20261214990001_backfill_descricao_folha_em_aberto.sql
git commit -m "feat(migration): backfill descrição da folha em aberto

Função plpgsql descricao_titulo_folha(uuid) espelha a regra TS do Task 2.
Reescreve a descricao de todo contas_avulsas com folha_id e
status='aprovada' (3 linhas em 14/12/2026), registrando a mudança em
contas_avulsas_historico. Idempotente: só UPDATE se o texto difere."
```

---

## Checklist final

- [ ] `pnpm tsc --noEmit` limpo
- [ ] `pnpm lint` limpo
- [ ] `pnpm vitest run` tudo verde
- [ ] `pnpm build` OK
- [ ] Novo título de folha aprovado em dev usa o texto novo
- [ ] Os 3 títulos em aberto já estão com texto novo na lista
- [ ] Badges das duas abas (Títulos + People) coincidem
- [ ] `lib/types.ts` atualizado se necessário (não deveria; só reusamos enums existentes)
