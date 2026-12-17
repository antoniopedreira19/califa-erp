# Envio Parcial da 2ª Parcela do 13º — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar o modelo tudo-ou-nada da folha de 13º (botões "Fechar 1ª/2ª parcela") por envio parcial por linha: RH seleciona N linhas, confirma, sistema envia a parcela pendente de cada uma; status global da folha vira derivado automático.

**Architecture:** Banco ganha 1 função + 1 trigger que recalculam `decimo_terceiro_folhas.status` monotonicamente a partir do estado real de `folhas_pagamento`. Server action nova (`enviarSelecionadasDecimoTerceiro`) reutiliza `lib/decimo-terceiro/montar-folhas-parcela.ts` (lib pura) pra montar as linhas, usa `INSERT ... ON CONFLICT DO NOTHING` via UNIQUE já existente, e trata devolução com UPDATE. UI substitui os dois botões antigos por checkbox-por-linha + botão único "Enviar selecionadas (N)" + modal de confirmação com 2 passos quando houver mistura de parcelas.

**Tech Stack:** Next.js App Router (server components + server actions), Supabase Postgres + RLS + triggers, React Hook Form + Zod, shadcn/ui (`Checkbox`, `Badge`, `Dialog`), Tailwind, `node --import tsx --test` para testes de lib pura.

**Spec:** `docs/superpowers/specs/2026-12-17-envio-parcial-13o-design.md`

## Global Constraints

- **CLAUDE.md § FLUXO-BANCO:** migrations numeradas, aplicadas pelo MCP; GRANT `authenticated`, nunca `anon`; policies RLS usam `(select auth.uid())` quando couber.
- **CLAUDE.md § PII:** zero nome real em testes, fixtures, migrations. Placeholders: `COLABORADOR NNN EXEMPLO`, CPF `190.000.NNN-00`.
- **CLAUDE.md § PERFORMANCE:** derivação de progresso roda server-side via COUNT FILTER; `prefetch={false}` em Links da folha quando listar 5+ linhas; `Promise.all` em queries independentes.
- **Multi-tenant:** toda query filtra `tenant_id = session.activeTenant.id`.
- **Ortografia pt-BR:** toda string visível com acentos. Identificadores podem ficar sem acento.
- **Enum `folha_tipo` literal:** `'decimo_terceiro_1a_parcela'` e `'decimo_terceiro_2a_parcela'` (confirmado em `actions.ts:1306-1309`).
- **Enum `decimo_terceiro_folha_status` ordem:** `rascunho(1) < fechada_parcial_1(2) < fechada_parcial_2(3) < concluida(4)` — confirmado via `pg_enum.enumsortorder`; comparação `<` direta funciona.
- **UNIQUE existente usado para idempotência:** `folhas_pagamento_tenant_ano_mes_colab_origem_tipo_ff_idx` em `(tenant_id, competencia_ano, competencia_mes, colaborador_id, origem, tipo, tipo_folha_ferias) NULLS NOT DISTINCT`.
- **Tipos à mão:** `lib/types.ts` recebe `EnviarSelecionadasInput` e `EnviarSelecionadasResult` no mesmo commit que o uso.
- **Status é monotônico:** nunca desce; devolução pelo Financeiro não volta `fechada_parcial_1` pra `rascunho`.

## Review Focus

Entradas que o spec implica mas que precisam teste atribuído:

1. **Seleção com linha de `avos=0`** — deve ser filtrada silenciosamente pela server action (sem erro). — **Task 3**.
2. **Devolução → reenvio** — linha com `folhas_pagamento` em `pendente_correcao` volta a aparecer no checkbox; próximo envio faz UPDATE (não INSERT), preservando `id`. — **Task 3**.
3. **Idempotência de re-envio** — chamar `enviarSelecionadas` 2x com os mesmos ids é no-op na segunda vez (nenhum INSERT duplicado graças ao ON CONFLICT). — **Task 3**.
4. **Monotonicidade do status** — devolução faz status permanecer em `fechada_parcial_1`/`_2`, nunca desce. — **Task 2**.
5. **Trigger não reentra** — INSERT em `folhas_pagamento` dispara trigger que faz UPDATE em `decimo_terceiro_folhas.status`; segundo evento não re-dispara trigger de volta (confirmação por teste integrado). — **Task 2**.
6. **Mistura 1ª + 2ª na mesma seleção** — modal mostra dois passos; cancelar no segundo não desfaz o primeiro já confirmado. — **Task 5**.

---

### Task 1: Fundação de banco — função + trigger de status derivado

**Entrega:** função SQL que recalcula `decimo_terceiro_folhas.status` a partir do estado real de `folhas_pagamento` (monotônica), e trigger que a chama automaticamente após qualquer mudança em folhas de 13. Sem UI, sem código TS.

**Files:**
- Create: `supabase/migrations/20261217200001_recalcular_status_folha_13.sql`
- Create: `supabase/migrations/20261217200002_trg_folhas_pagamento_recalcula_status_folha_13.sql`

**Interfaces:**
- Produces:
  - Função `public.recalcular_status_folha_13(p_folha_id uuid) RETURNS decimo_terceiro_folha_status` — monotônica.
  - Trigger `trg_folhas_pagamento_recalcula_status_folha_13` em `public.folhas_pagamento` AFTER INSERT/UPDATE/DELETE, com `WHEN (COALESCE(NEW.decimo_terceiro_linha_id, OLD.decimo_terceiro_linha_id) IS NOT NULL)`.
  - Comportamento da função (spec §4):
    - `v_pagas = v_elegiveis > 0` → `concluida`
    - `v_com_2a = v_elegiveis > 0` → `fechada_parcial_2`
    - `v_com_1a = v_elegiveis > 0` → `fechada_parcial_1`
    - senão → `rascunho`
    - Se `v_novo < v_atual`, retorna `v_atual` sem UPDATE.
  - Filtros: `avos > 0` em `decimo_terceiro_linhas`; `status IN ('enviada','aprovada','paga')` em `folhas_pagamento`.

- [ ] **Step 1: Escrever migration da função**

Create `supabase/migrations/20261217200001_recalcular_status_folha_13.sql`. Corpo exato copiado do spec §4 (função `recalcular_status_folha_13`). GRANT `EXECUTE ... TO authenticated`.

- [ ] **Step 2: Aplicar migration via MCP**

Rodar `apply_migration` com a migration do step 1. Verificar sem erro.

- [ ] **Step 3: Teste manual via MCP — função com folha hipotética**

Executar via `execute_sql`:
```sql
SELECT public.recalcular_status_folha_13('b183ff5d-5e65-4f86-b1d6-8738f652695a'::uuid);
```
Esperado: retorna `fechada_parcial_1` (estado atual da folha da California 2026; já sem folhas de 2ª após reversão).

- [ ] **Step 4: Escrever migration do trigger**

Create `supabase/migrations/20261217200002_trg_folhas_pagamento_recalcula_status_folha_13.sql`.
```sql
CREATE OR REPLACE FUNCTION public.trg_fn_recalc_status_folha_13()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_linha_id uuid; v_folha_id uuid;
BEGIN
  v_linha_id := COALESCE(NEW.decimo_terceiro_linha_id, OLD.decimo_terceiro_linha_id);
  IF v_linha_id IS NULL THEN RETURN NULL; END IF;
  SELECT folha_id INTO v_folha_id FROM public.decimo_terceiro_linhas WHERE id = v_linha_id;
  IF v_folha_id IS NOT NULL THEN
    PERFORM public.recalcular_status_folha_13(v_folha_id);
  END IF;
  RETURN NULL;
END$$;

CREATE TRIGGER trg_folhas_pagamento_recalcula_status_folha_13
AFTER INSERT OR UPDATE OR DELETE ON public.folhas_pagamento
FOR EACH ROW
WHEN (COALESCE(NEW.decimo_terceiro_linha_id, OLD.decimo_terceiro_linha_id) IS NOT NULL)
EXECUTE FUNCTION public.trg_fn_recalc_status_folha_13();
```

- [ ] **Step 5: Aplicar migration via MCP e verificar**

Rodar `apply_migration`. Verificar que o trigger existe:
```sql
SELECT tgname FROM pg_trigger WHERE tgrelid = 'public.folhas_pagamento'::regclass AND tgname LIKE '%recalcula_status%';
```
Esperado: 1 linha.

- [ ] **Step 6: Teste de monotonicidade via MCP**

Com a folha da California 2026 (status atual `fechada_parcial_1`), simular INSERT + DELETE de uma folha de 13 fake num savepoint e confirmar que o status final é `fechada_parcial_1` (não voltou pra `rascunho`):
```sql
BEGIN;
SAVEPOINT s1;
-- inserir folha de 2a fake pra 1 linha elegivel → vira fechada_parcial_1 ainda (pq nao sao todas)
-- deletar
-- status final ainda fechada_parcial_1
ROLLBACK TO s1;
ROLLBACK;
```

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20261217200001_*.sql supabase/migrations/20261217200002_*.sql
git commit -m "feat(13o): funcao + trigger de status derivado monotonico na folha de 13o"
```

---

### Task 2: Testes da função SQL via `node --test`

**Entrega:** testes end-to-end que criam folha de 13 fake, inserem linhas, inserem folhas de pagamento em vários estados, e confirmam que `decimo_terceiro_folhas.status` termina correto. Garante monotonicidade e trigger não-reentrante.

**Files:**
- Create: `supabase/tests/recalcular-status-folha-13.test.ts`
- Modify: `package.json` (registrar script `test:sql:13` se ainda não existe)

**Interfaces:**
- Consumes: função + trigger da Task 1.

- [ ] **Step 1: Escrever teste "status sobe pra fechada_parcial_1 quando todas as 1ª entram"**

Em `supabase/tests/recalcular-status-folha-13.test.ts`:
```ts
test("status vira fechada_parcial_1 quando 100% das linhas tem 1a enviada", async () => {
  // dado: folha com 2 linhas (avos > 0), zero folhas_pagamento
  // quando: inserir folha_pagamento 1a 'enviada' pras 2 linhas
  // entao: decimo_terceiro_folhas.status = 'fechada_parcial_1'
});
```

- [ ] **Step 2: Escrever teste "status NÃO desce após devolução"**

```ts
test("status permanece fechada_parcial_1 quando uma 1a vira pendente_correcao", async () => {
  // dado: folha com status fechada_parcial_1 (2/2 enviadas)
  // quando: UPDATE uma folha_pagamento pra status='pendente_correcao'
  // entao: decimo_terceiro_folhas.status continua 'fechada_parcial_1'
});
```

- [ ] **Step 3: Escrever teste "trigger não reentra"**

```ts
test("trigger nao causa UPDATE infinito em decimo_terceiro_folhas", async () => {
  // dado: folha com 1 linha
  // quando: inserir folha_pagamento 1a
  // entao: n chamadas de trg_fn_recalc_status_folha_13 = 1 (medir via pg_stat_user_functions)
});
```

- [ ] **Step 4: Escrever teste "linhas avos=0 ignoradas"**

```ts
test("linhas com avos=0 nao contam como elegiveis", async () => {
  // dado: folha com 2 linhas (1 avos=12, 1 avos=0)
  // quando: inserir folha_pagamento 1a pra linha avos=12
  // entao: status = 'fechada_parcial_1' (porque v_elegiveis=1, v_com_1a=1)
});
```

- [ ] **Step 5: Rodar os testes — todos devem passar**

```bash
node --import tsx --test supabase/tests/recalcular-status-folha-13.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add supabase/tests/recalcular-status-folha-13.test.ts package.json
git commit -m "test(13o): monotonicidade e nao-reentrancia do trigger de status"
```

---

### Task 3: Server action `enviarSelecionadasDecimoTerceiro`

**Entrega:** action que recebe `(folhaId, linhaIds[])`, descobre qual parcela cada linha tem pendente, monta via lib existente, insere/atualiza em `folhas_pagamento`, replica alocação, registra audit.

**Files:**
- Modify: `app/(app)/rh/decimo-terceiro/actions.ts` (adicionar a nova action; remover `fecharPrimeiraParcelaDecimoTerceiro` e `fecharSegundaParcelaDecimoTerceiro` só na Task 6 após UI pronta)
- Modify: `lib/types.ts` (adicionar `EnviarSelecionadasInput` + `EnviarSelecionadasResult`)
- Create: `app/(app)/rh/decimo-terceiro/actions.enviar-selecionadas.test.ts`

**Interfaces:**
- Consumes: `montarFolhasParcela(linha, parcela)` de `lib/decimo-terceiro/montar-folhas-parcela.ts`; `replicar_alocacao_para_folha(uuid)` RPC; função+trigger da Task 1.
- Produces:
  ```ts
  export type EnviarSelecionadasInput = {
    folhaId: string;
    linhaIds: string[];
  };
  export type EnviarSelecionadasResult = ActionResult<{
    enviadas_1a: number;
    enviadas_2a: number;
    puladas_sem_pendente: number;
    novo_status: DecimoTerceiroFolhaStatus;
  }>;
  export async function enviarSelecionadasDecimoTerceiro(
    input: EnviarSelecionadasInput,
  ): Promise<EnviarSelecionadasResult>;
  ```
- Lógica (spec §3):
  1. Carrega linhas selecionadas (snapshot completo) com left-join em `folhas_pagamento` por `decimo_terceiro_linha_id`.
  2. Pra cada linha: decide parcela pendente (1ª se não tem `tipo='decimo_terceiro_1a_parcela'` em `status IN ('enviada','aprovada','paga')`; senão 2ª; senão pula). Trata `pendente_correcao` como "a enviar" via UPDATE.
  3. Chama `montarFolhasParcela(linhaParaMontar, parcela)` pra cada linha-parcela.
  4. `INSERT ... ON CONFLICT (tenant_id, competencia_ano, competencia_mes, colaborador_id, origem, tipo, tipo_folha_ferias) DO NOTHING`.
  5. Pra linhas em `pendente_correcao`: `UPDATE folhas_pagamento SET status='enviada', enviada_em=now(), enviada_por=user` pelo id existente.
  6. `replicar_alocacao_para_folha` em cada folha nova.
  7. Audit events (1 ou 2 conforme parcelas enviadas).
  8. Retorna contagens + `novo_status` lido de `decimo_terceiro_folhas` após trigger.

- [ ] **Step 1: Adicionar tipos em `lib/types.ts`**

Adicionar `EnviarSelecionadasInput`, `EnviarSelecionadasResult` conforme Interfaces acima.

- [ ] **Step 2: Escrever teste "envia 1ª parcela pra linha sem folha_pagamento"**

Em `app/(app)/rh/decimo-terceiro/actions.enviar-selecionadas.test.ts`:
```ts
test("envia 1a parcela quando linha nao tem folha_pagamento ainda", async () => {
  // setup: folha + 1 linha PJ avos=12, sem folha_pagamento
  // acao: enviarSelecionadasDecimoTerceiro({ folhaId, linhaIds: [linha.id] })
  // assert: result.enviadas_1a=1, enviadas_2a=0; 1 linha em folhas_pagamento tipo=1a status=enviada
});
```

- [ ] **Step 3: Escrever teste "envia 2ª parcela quando 1ª já está paga"**

```ts
test("envia 2a parcela quando 1a esta paga", async () => {
  // setup: folha + 1 linha PJ + folha_pagamento 1a status='paga'
  // acao: enviarSelecionadas({ folhaId, linhaIds: [linha.id] })
  // assert: result.enviadas_1a=0, enviadas_2a=1; 1 folha_pagamento tipo=2a status=enviada
});
```

- [ ] **Step 4: Escrever teste "pula linha sem pendente"**

```ts
test("pula linha com ambas parcelas pagas", async () => {
  // setup: folha + 1 linha + folha_pagamento 1a paga + folha_pagamento 2a paga
  // acao: enviarSelecionadas com essa linha
  // assert: result.enviadas_1a=0, enviadas_2a=0, puladas_sem_pendente=1
});
```

- [ ] **Step 5: Escrever teste "idempotência"**

```ts
test("segunda chamada com mesmos ids e no-op", async () => {
  // setup: folha + 1 linha
  // acao: enviarSelecionadas 2x
  // assert: 1 folha_pagamento na primeira; segunda tem enviadas_1a=0 e puladas_sem_pendente=1
});
```

- [ ] **Step 6: Escrever teste "linha devolvida: UPDATE, não INSERT"**

```ts
test("linha com folha em pendente_correcao vai pra enviada via UPDATE", async () => {
  // setup: folha + 1 linha + folha_pagamento 1a status='pendente_correcao' (id conhecido)
  // acao: enviarSelecionadas
  // assert: result.enviadas_1a=1; o id da folha_pagamento é o MESMO de antes; status='enviada'
});
```

- [ ] **Step 7: Escrever teste "avos=0 filtrado"**

```ts
test("linha com avos=0 e pulada silenciosamente", async () => {
  // setup: folha + 1 linha avos=0 (e outra avos=12)
  // acao: enviarSelecionadas com as 2 linhas
  // assert: result.puladas_sem_pendente conta o avos=0 ou result ignora; nenhum erro
});
```

- [ ] **Step 8: Escrever teste "híbrido gera 2 linhas (california + contabilidade)"**

```ts
test("hibrido clt_recibo gera folhas california (parte PJ) + contabilidade (parte CLT)", async () => {
  // setup: folha + 1 linha clt_recibo com parte_pj_segunda_parcela e parte_clt_segunda_parcela
  // e 1a já paga pra forçar envio da 2a
  // acao: enviarSelecionadas
  // assert: 2 folhas_pagamento inseridas (origens california + contabilidade)
});
```

- [ ] **Step 9: Implementar `enviarSelecionadasDecimoTerceiro` em `actions.ts`**

Seguir a lógica da seção Interfaces. Reutilizar `montarFolhasParcela` de `lib/decimo-terceiro/montar-folhas-parcela.ts`. `requireSession` + `pode(session.activeRole, "rh.decimo_terceiro.editar")` no topo. Validar que todas as linhaIds pertencem à `folhaId` no mesmo `tenantId` antes de qualquer escrita.

- [ ] **Step 10: Rodar testes — todos passam**

```bash
node --import tsx --test app/\(app\)/rh/decimo-terceiro/actions.enviar-selecionadas.test.ts
```

- [ ] **Step 11: Commit**

```bash
git add lib/types.ts app/\(app\)/rh/decimo-terceiro/actions.ts app/\(app\)/rh/decimo-terceiro/actions.enviar-selecionadas.test.ts
git commit -m "feat(13o): server action enviarSelecionadasDecimoTerceiro (envio parcial por linha)"
```

---

### Task 4: Progresso agregado — função de consulta

**Entrega:** função SQL que retorna contagens da folha de 13 agrupadas por parcela/estado, consumida pela faixa de progresso do server component.

**Files:**
- Create: `supabase/migrations/20261217200003_fn_progresso_folha_13.sql`
- Create: `supabase/tests/fn-progresso-folha-13.test.ts`

**Interfaces:**
- Produces:
  ```sql
  public.progresso_folha_13(p_folha_id uuid) RETURNS TABLE(
    parcela smallint,      -- 1 ou 2
    enviadas int,
    aprovadas int,
    pagas int,
    devolvidas int,        -- status='pendente_correcao'
    pendentes int,          -- elegíveis sem folha_pagamento em nenhum dos estados
    elegiveis int
  );
  ```
- Filtros: `avos > 0`.
- Uma linha por parcela (1 ou 2); sempre retorna as 2 linhas mesmo que vazias.

- [ ] **Step 1: Escrever migration**

Create `supabase/migrations/20261217200003_fn_progresso_folha_13.sql` com a função definida acima. GRANT `EXECUTE ... TO authenticated`.

- [ ] **Step 2: Aplicar migration via MCP**

Rodar `apply_migration`.

- [ ] **Step 3: Teste manual com folha real (California 2026)**

```sql
SELECT * FROM public.progresso_folha_13('b183ff5d-5e65-4f86-b1d6-8738f652695a'::uuid);
```
Esperado: 2 linhas; `parcela=1` com pendentes=197 (ou valor da folha); `parcela=2` com elegíveis=197 e tudo zerado exceto pendentes.

- [ ] **Step 4: Escrever teste de integração**

Em `supabase/tests/fn-progresso-folha-13.test.ts`:
```ts
test("progresso_folha_13 retorna 2 linhas sempre", async () => {
  // folha com 0 linhas → ainda retorna 2 linhas (tudo 0)
});
test("conta corretamente por estado", async () => {
  // folha com 3 linhas: 2 com 1a enviada, 1 com 1a aprovada, 0 com 2a
  // esperado: parcela=1 → enviadas=2, aprovadas=1; parcela=2 → tudo 0 ou pendentes=3
});
```

- [ ] **Step 5: Rodar testes — passam**

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261217200003_*.sql supabase/tests/fn-progresso-folha-13.test.ts
git commit -m "feat(13o): funcao progresso_folha_13 pra faixa de progresso"
```

---

### Task 5: UI — checkbox por linha + modal de confirmação + faixa de progresso

**Entrega:** página `/rh/decimo-terceiro/[ano]` ganha: faixa de progresso no topo (consome `progresso_folha_13`), checkbox por linha (visível quando a linha tem pendente), badge de estado por linha, botão fixo "Enviar selecionadas (N)", modal `Dialog` com 1 ou 2 passos conforme mistura de parcelas.

**Files:**
- Modify: `app/(app)/rh/decimo-terceiro/[ano]/page.tsx` (passar dados de progresso + estado por linha pros componentes)
- Create: `app/(app)/rh/decimo-terceiro/[ano]/_components/faixa-progresso.tsx` (server component)
- Create: `app/(app)/rh/decimo-terceiro/[ano]/_components/barra-selecao.tsx` (client component — gerencia seleção + abre modal)
- Create: `app/(app)/rh/decimo-terceiro/[ano]/_components/modal-enviar-selecionadas.tsx` (client component — 1 ou 2 passos)
- Create: `app/(app)/rh/decimo-terceiro/[ano]/_components/badge-estado-linha.tsx` (helper puro)
- Modify: `app/(app)/rh/decimo-terceiro/[ano]/_components/tabela-linhas.tsx` (adicionar coluna checkbox + coluna status com `BadgeEstadoLinha`)
- Create: `app/(app)/rh/decimo-terceiro/[ano]/_components/badge-estado-linha.test.ts`

**Interfaces:**
- Consumes:
  - `enviarSelecionadasDecimoTerceiro` (Task 3).
  - `progresso_folha_13` RPC (Task 4), consumida no server component da página.
- Produces:
  - `estadoDaLinha(linha, folhas): "1a_pendente" | "1a_enviada" | "1a_aprovada" | "1a_devolvida" | "2a_pendente" | "2a_enviada" | "2a_aprovada" | "2a_devolvida" | "concluido" | "sem_direito"` — helper puro em `badge-estado-linha.tsx`.
  - `<BadgeEstadoLinha estado={...} />` — componente que mapeia estado → cor+label (spec §6).
  - `<BarraSelecao linhas={...} folhaId={...} />` — gerencia estado de seleção e abre modal.
  - `<ModalEnviarSelecionadas open={...} linhasSelecionadas={...} onConfirm={...} />` — 1 ou 2 passos.

- [ ] **Step 1: Escrever teste de `estadoDaLinha` (lib pura)**

Em `badge-estado-linha.test.ts`:
```ts
test("linha sem folha_pagamento, avos > 0 → 1a_pendente", ...);
test("linha com folha 1a status='enviada' → 1a_enviada", ...);
test("linha com folha 1a status='paga', sem 2a → 2a_pendente", ...);
test("linha com folha 2a status='paga' → concluido", ...);
test("linha com folha 1a status='pendente_correcao' → 1a_devolvida", ...);
test("linha avos=0 → sem_direito", ...);
```

- [ ] **Step 2: Implementar `estadoDaLinha` em `badge-estado-linha.tsx`**

Função pura que recebe a linha + array de folhas_pagamento dela e retorna o estado conforme spec §6.

- [ ] **Step 3: Implementar `<BadgeEstadoLinha>` usando `Badge` do shadcn/ui**

Mapeia estado → variant+label (ver spec §6 pra cores).

- [ ] **Step 4: Implementar `<FaixaProgresso>` (server component)**

Chama `progresso_folha_13(folhaId)` via supabase client; renderiza 2 linhas (1ª e 2ª) com contagens (spec §7).

- [ ] **Step 5: Implementar `<BarraSelecao>` (client component)**

Mantém `Set<string>` de linhaIds selecionadas via `useState`. Botão "Enviar selecionadas (N)" desabilitado quando N=0. Ao clicar: calcula separação 1ª vs 2ª (usando `estadoDaLinha`) e abre `<ModalEnviarSelecionadas>`.

- [ ] **Step 6: Implementar `<ModalEnviarSelecionadas>`**

Props: `linhasPorParcela: { parcela: 1|2, linhas: LinhaRow[] }[]`. Se tiver 2 parcelas, mostra passo 1 (confirma 1ª) e, após confirmar, passo 2 (confirma 2ª). Cada confirmação chama `enviarSelecionadasDecimoTerceiro` com só os ids daquela parcela.

- [ ] **Step 7: Modificar `<TabelaLinhas>` pra incluir coluna checkbox + coluna status**

Checkbox só aparece se `estadoDaLinha !== 'concluido' && !== 'sem_direito'`. Header tem "Selecionar todas pendentes 1ª" / "Selecionar todas pendentes 2ª" / "Selecionar todas pendentes" num dropdown.

- [ ] **Step 8: Rodar testes de lib pura**

```bash
node --import tsx --test app/\(app\)/rh/decimo-terceiro/\[ano\]/_components/badge-estado-linha.test.ts
```

- [ ] **Step 9: Verificação manual no navegador**

Rodar `npm run dev`, navegar pra `/rh/decimo-terceiro/2026` do tenant Agência California. Confirmar visualmente:
- Faixa de progresso mostra 198 pendentes na 1ª, 198 pendentes na 2ª.
- Linhas têm checkbox visível (exceto as sem direito).
- Selecionar 3 linhas → botão fica "Enviar selecionadas (3)".
- Clicar → modal abre com resumo por parcela.
- Cancelar sem enviar.

- [ ] **Step 10: Commit**

```bash
git add app/\(app\)/rh/decimo-terceiro/\[ano\]/
git commit -m "feat(13o): UI de envio parcial — checkbox por linha, modal de confirmacao, faixa de progresso"
```

---

### Task 6: Remoção dos botões legados

**Entrega:** actions `fecharPrimeiraParcelaDecimoTerceiro` e `fecharSegundaParcelaDecimoTerceiro` deletadas; botões removidos da UI. "Selecionar todas pendentes da parcela N" é o único caminho pra enviar em lote.

**Files:**
- Modify: `app/(app)/rh/decimo-terceiro/actions.ts` (deletar as 2 actions antigas + função interna `fecharParcela`)
- Modify: `app/(app)/rh/decimo-terceiro/[ano]/page.tsx` ou componente do botão (remover UI dos botões antigos)

**Interfaces:**
- Consumes: nada novo. Task 3 e 5 já supriram.

- [ ] **Step 1: Procurar usos das 2 actions antigas**

```bash
rg "fecharPrimeiraParcelaDecimoTerceiro|fecharSegundaParcelaDecimoTerceiro" --type ts
```
Esperado: só o lugar que chama + a definição. Se aparecer teste, atualizar na mesma task.

- [ ] **Step 2: Deletar as 3 funções em `actions.ts`**

Remover `fecharPrimeiraParcelaDecimoTerceiro` (1244-1248), `fecharSegundaParcelaDecimoTerceiro` (1250-1254), `fecharParcela` (1256-1469).

- [ ] **Step 3: Remover import do botão + UI do botão na página**

Localizar `<FecharParcelaButton>` (ou similar) na página; deletar o componente e seu arquivo se estava isolado.

- [ ] **Step 4: Rodar `npx tsc --noEmit`**

Esperado: zero erros. Qualquer uso restante aparece aqui.

- [ ] **Step 5: Verificação manual no navegador**

Confirmar que não há mais botões "Fechar 1ª/2ª parcela" na tela.

- [ ] **Step 6: Commit**

```bash
git add app/\(app\)/rh/decimo-terceiro/
git commit -m "refactor(13o): remove botoes legados fecharPrimeira/SegundaParcelaDecimoTerceiro (substituidos por envio parcial)"
```

---

### Task 7: Smoke test end-to-end em staging/produção

**Entrega:** validação final com dado real da California 2026.

- [ ] **Step 1: Verificar estado atual via MCP**

```sql
SELECT status FROM decimo_terceiro_folhas WHERE tenant_id='d2a02c10-9c7e-4157-8dd5-84bbf5a7044c' AND ano=2026;
SELECT * FROM progresso_folha_13('b183ff5d-5e65-4f86-b1d6-8738f652695a'::uuid);
```
Esperado: status `fechada_parcial_1`; progresso 1ª tudo exceto pendentes=3 (Elaine/Philipe/Raphael ainda sem 1ª), 2ª tudo pendentes.

- [ ] **Step 2: Entrar no sistema como admin, abrir folha 2026**

Verificar que faixa de progresso bate com o Step 1.

- [ ] **Step 3: Selecionar 1 linha PJ qualquer com 1ª paga e enviar 2ª**

Confirmar: modal mostra "1 linha na 2ª parcela R$ X,XX". Confirmar envio.

- [ ] **Step 4: Verificar via MCP que resultado é o esperado**

```sql
SELECT status FROM decimo_terceiro_folhas WHERE ... ;
-- ainda fechada_parcial_1
SELECT * FROM progresso_folha_13(...) WHERE parcela=2;
-- enviadas=1
```

- [ ] **Step 5: Reverter o smoke test (opcional, se foi dado-real)**

Deletar a `folhas_pagamento` criada no Step 3.

- [ ] **Step 6: Documentar no handoff**

Adicionar linha em `docs/HANDOFF.md` com link pra PR e status da entrega.

- [ ] **Step 7: Commit do handoff**

```bash
git add docs/HANDOFF.md
git commit -m "docs: handoff do envio parcial da 2a parcela do 13o"
```

---

## Ordem e dependências

```
Task 1 (banco)  ──►  Task 2 (testes banco)
    └──►  Task 4 (fn progresso)  ──►  Task 5 (UI)
    └──►  Task 3 (server action)  ──►  Task 5 (UI)
                                        └──►  Task 6 (remoção legado)
                                                └──►  Task 7 (smoke)
```

Task 1 → 2 → 4 → 3 → 5 → 6 → 7 é a ordem linear mais segura.

## Self-Review

- **Spec coverage:** §1 seleção/ação → Task 3 + 5. §2 modal → Task 5. §3 server action → Task 3. §4 derivação status → Task 1 + 2. §5 trigger → Task 1 + 2. §6 badge → Task 5. §7 faixa progresso → Task 4 + 5. §8 checkbox quando aparece → Task 5. §9 audit → Task 3. §10 devolução → Task 3 (teste Step 6). §11 remoção legado → Task 6.
- **Step scan:** steps com corpo mínimo; código só aparece em teste (nome + asserts) ou migration (padrão do spec). Nenhum `TBD` / `handle edge cases` solto.
- **Type consistency:** `EnviarSelecionadasInput/Result` definidos uma vez na Task 3 e consumidos na Task 5. `estadoDaLinha` retorna união de literais fixada na Task 5 Step 1.
- **Review Focus:** 6 itens, cada um atribuído a task-dona com teste.
- **Proporção:** plano cobre 7 tasks, spec de ~250 linhas → razoável (não é transcript).

---

**Plan complete and saved to `docs/superpowers/plans/2026-12-17-envio-parcial-13o.md`. Please review the plan. Which execution approach would you prefer?**

- **Subagent-driven** — A fresh subagent implements each task and a fresh reviewer checks it before the next one starts, then a whole-branch review at the end. Most thorough; costs a fresh context per task and per review.
- **Native** — I implement every task myself in this session, the way this harness runs work, then one fresh reviewer on the most capable model checks the whole branch. Cheapest and fastest; no independent review until the end.

**For this plan I recommend Subagent-driven, because há 7 tasks que tocam banco + lib + server action + UI, com dependências em cadeia, e um erro silencioso (status derivado quebrando monotonicidade, ou trigger reentrando em loop) teria custo alto em produção — vale uma revisão fresca por task.** Does the plan capture what you want, and which approach should we use?
