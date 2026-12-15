# Convite do RH com escopo de empresas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir que o RH escolha o escopo de acesso (empresas e regionais) no fluxo de convite do colaborador, com default inferido da alocação vigente, e editar esse escopo depois pelo mesmo card de acesso.

**Architecture:** Reusa o componente `AcessoEmpresasEditor`, a tabela `empresa_members` e os helpers RLS existentes. Extrai a materialização (`delete + insert`) hoje interna ao admin para um helper compartilhado em `lib/auth/empresa-members.ts`. Adiciona `inferirEscopoInicialColaborador` que lê a alocação vigente (via `buscarAlocacaoVigente` já existente) e produz o default do editor. Server actions do RH usam `createServiceClient()` com autorização `rh.colaboradores.editar` — RLS admin-only da tabela não muda.

**Tech Stack:** Next.js App Router 15 + React 19 + TypeScript + Supabase JS (service client no server) + shadcn/ui (Dialog, Select, Checkbox, Popover) + zod + vitest.

**Spec:** [docs/superpowers/specs/2026-12-14-convite-rh-escopo-empresas-design.md](../specs/2026-12-14-convite-rh-escopo-empresas-design.md)

## Global Constraints

- **CLAUDE.md — dados pessoais nunca entram no repo.** Nenhum fixture/test pode usar CPF/CNPJ/email/telefone/nome reais. Usar placeholders documentados (ex.: `colaborador_001@exemplo.com`, `COLABORADOR 001 EXEMPLO`).
- **Ortografia em pt-BR correta em toda string visível ao usuário.** Labels, placeholders, mensagens de erro/toast e banners com acento e cedilha.
- **Nunca expor `SUPABASE_SERVICE_ROLE_KEY` no navegador.** Toda materialização de `empresa_members` acontece em server action com `createServiceClient()`.
- **Autorização em código, RLS como defesa em profundidade.** Gates por `checarPermissao(session, "rh.colaboradores.editar")`; a RLS admin-only de `empresa_members` permanece intocada.
- **Migrations:** esta feature **não cria migration** — tabela `empresa_members`, funções e triggers já existem em `20260909000001_empresa_members.sql`.
- **Performance regra:** server component faz queries em paralelo (`Promise.all`), não em série. Vale no `page.tsx` do colaborador.
- **TypeScript types escritos à mão em `lib/types.ts`.** Shapes novos (ex.: `EscopoColaboradorAtual`) ficam ali.

## Review Focus

Inputs implícitos pelo spec que nenhuma task cobriria por acidente — cada um fica com o seu teste no owner.

- **Colaborador sem alocação viva** → default retornado é `{ escopo: "todas", empresas: [] }`, sem erro. (Task 1, step de teste já incluso.)
- **Alocação com `usa_rateio_empresa=true` em uma empresa e `false` em outra** → o item com rateio padrão vira `{ empresa_id, regionais: "all" }`; o item com regionais explícitas usa os IDs em `itens_regionais`. (Task 1.)
- **Alvo com role `administrador`** → `convidarColaborador` e `atualizarEscopoColaborador` pulam a materialização de `empresa_members` e retornam `ok:true` sem chamar o helper. (Task 3 e Task 4.)
- **Vincular profile existente com flag `preservar_escopo_existente: true`** → não chama `substituirEscopoEmpresaDoUsuario`; `empresa_members` fica inalterado; audit recebe `escopo_preservado: true`. (Task 3.)
- **`escopo="personalizado"` com lista vazia** → `substituirEscopoEmpresaDoUsuario` retorna `{ ok: false, message: "Escolha pelo menos uma empresa ou mude para 'todas'." }`. (Task 2.)

---

## File Structure

**Criar:**
- `lib/auth/escopo-default-colaborador.ts` — infere `{ escopo, empresas }` da alocação vigente.
- `lib/auth/escopo-default-colaborador.test.ts`
- `lib/auth/empresa-members.ts` — helper puro `expandirEntradasParaInsert` + helper com DB `substituirEscopoEmpresaDoUsuario` (guard-rails + `delete + insert`).
- `lib/auth/empresa-members.test.ts` — cobre guard-rails na parte pura.
- `app/(app)/rh/colaboradores/[id]/modal-editar-escopo.tsx` — modal de edição pós-convite.

**Modificar:**
- `app/(app)/admin/usuarios/actions.ts` — `atualizarPermissoes` passa a usar o helper compartilhado.
- `app/(app)/rh/colaboradores/actions-acesso.ts` — `convidarColaborador` e `vincularColaboradorAProfileExistente` passam a aceitar escopo e `preservar_escopo_existente`; adiciona `carregarEscopoColaborador` e `atualizarEscopoColaborador`.
- `app/(app)/rh/colaboradores/[id]/page.tsx` — carrega empresas/regionais/escopoInicial/escopoAtual no `Promise.all` existente, passa como prop.
- `app/(app)/rh/colaboradores/[id]/card-acesso.tsx` — recebe props novas, abre o `ModalEditarEscopoAcesso` por um botão novo, trata caso admin.
- `app/(app)/rh/colaboradores/[id]/modal-convidar-acesso.tsx` — recebe props novas, renderiza `AcessoEmpresasEditor`, banner + botão "Manter acesso atual" no caminho profile-existente.
- `lib/types.ts` — adiciona `EscopoColaboradorAtual = { escopo: "todas" | "personalizado"; empresas: AcessoEmpresa[] }` (reusa `AcessoEmpresa` do editor).

---

## Task 1: Helper `inferirEscopoInicialColaborador`

**Files:**
- Create: `lib/auth/escopo-default-colaborador.ts`
- Create: `lib/auth/escopo-default-colaborador.test.ts`

**Interfaces:**
- Consumes: `buscarAlocacaoVigente(supabase, colaboradorId, tenantId)` de `lib/alocacao/montar-snapshot.ts` — retorna `AlocacaoVigenteSnapshot | null`, onde `snapshot.itens: Array<{ id, empresa_id, usa_rateio_empresa, ... }>` e `snapshot.regionais: Array<{ alocacao_item_id, regional_id, ... }>`.
- Produces:
  ```ts
  export type EscopoDefault = {
    escopo: "todas" | "personalizado";
    empresas: Array<{ empresaId: string; regionais: "all" | string[] }>;
  };
  export async function inferirEscopoInicialColaborador(opts: {
    supabase: SupabaseClient;
    colaboradorId: string;
    tenantId: string;
  }): Promise<EscopoDefault>;
  ```

- [ ] **Step 1: Escrever testes unitários cobrindo os 4 cenários**

```ts
// lib/auth/escopo-default-colaborador.test.ts
describe("inferirEscopoInicialColaborador", () => {
  it("retorna escopo 'todas' quando colaborador não tem alocação vigente", async () => {
    const supabase = fakeSupabase({ pacote: null });
    const r = await inferirEscopoInicialColaborador({ supabase, colaboradorId: "c1", tenantId: "t1" });
    expect(r).toEqual({ escopo: "todas", empresas: [] });
  });

  it("item com usa_rateio_empresa=true vira regionais: 'all'", async () => {
    const supabase = fakeSupabase({
      pacote: { id: "p1" },
      itens: [{ id: "i1", empresa_id: "e1", usa_rateio_empresa: true }],
      regionais: [],
    });
    const r = await inferirEscopoInicialColaborador({ supabase, colaboradorId: "c1", tenantId: "t1" });
    expect(r).toEqual({
      escopo: "personalizado",
      empresas: [{ empresaId: "e1", regionais: "all" }],
    });
  });

  it("item com usa_rateio_empresa=false lista as regionais explícitas", async () => {
    const supabase = fakeSupabase({
      pacote: { id: "p1" },
      itens: [{ id: "i1", empresa_id: "e1", usa_rateio_empresa: false }],
      regionais: [
        { alocacao_item_id: "i1", regional_id: "r1" },
        { alocacao_item_id: "i1", regional_id: "r2" },
      ],
    });
    const r = await inferirEscopoInicialColaborador({ supabase, colaboradorId: "c1", tenantId: "t1" });
    expect(r.escopo).toBe("personalizado");
    expect(r.empresas).toEqual([{ empresaId: "e1", regionais: ["r1", "r2"] }]);
  });

  it("alocação mista (empresa com rateio padrão + empresa com regionais explícitas)", async () => {
    const supabase = fakeSupabase({
      pacote: { id: "p1" },
      itens: [
        { id: "i1", empresa_id: "e1", usa_rateio_empresa: true },
        { id: "i2", empresa_id: "e2", usa_rateio_empresa: false },
      ],
      regionais: [{ alocacao_item_id: "i2", regional_id: "r1" }],
    });
    const r = await inferirEscopoInicialColaborador({ supabase, colaboradorId: "c1", tenantId: "t1" });
    expect(r.empresas).toEqual([
      { empresaId: "e1", regionais: "all" },
      { empresaId: "e2", regionais: ["r1"] },
    ]);
  });
});
```

`fakeSupabase` é um stub local do arquivo de teste que simula apenas as 3 queries de `buscarAlocacaoVigente`. Sem conexão real.

- [ ] **Step 2: Rodar os testes e confirmar que falham por módulo inexistente**

Run: `npm run test -- lib/auth/escopo-default-colaborador`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar `inferirEscopoInicialColaborador`**

Chama `buscarAlocacaoVigente`. Se `null`, retorna `{ escopo: "todas", empresas: [] }`. Senão, agrupa `snapshot.regionais` por `alocacao_item_id` e mapeia cada item em `{ empresaId, regionais: "all" | string[] }` conforme regra do spec (seção 3).

- [ ] **Step 4: Rodar os testes e confirmar que passam**

Run: `npm run test -- lib/auth/escopo-default-colaborador`
Expected: 4/4 PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/auth/escopo-default-colaborador.ts lib/auth/escopo-default-colaborador.test.ts
git commit -m "feat(rh): helper que infere escopo de empresas da alocação vigente"
```

---

## Task 2: Helper compartilhado `substituirEscopoEmpresaDoUsuario`

**Files:**
- Create: `lib/auth/empresa-members.ts`
- Create: `lib/auth/empresa-members.test.ts`
- Modify: `app/(app)/admin/usuarios/actions.ts` (refatorar `atualizarPermissoes` pra usar o helper)

**Interfaces:**
- Consumes: `createServiceClient` do `lib/supabase/server`.
- Produces:
  ```ts
  // Parte pura — expande entradas em rows prontas pra insert
  export type EntradaEscopo = { empresa_id: string; regionais: "all" | string[] };
  export type EmpresaMemberRow = {
    tenant_id: string;
    user_id: string;
    empresa_id: string;
    regional_id: string | null;
    status: "ativo";
    created_by: string;
  };
  export function expandirEntradasParaInsert(opts: {
    tenantId: string;
    userId: string;
    actorId: string;
    entradas: EntradaEscopo[];
  }): EmpresaMemberRow[];

  // Parte com DB
  export async function substituirEscopoEmpresaDoUsuario(opts: {
    service: SupabaseClient; // service client
    tenantId: string;
    userId: string;
    actorId: string;
    escopo: "todas" | "personalizado";
    entradas: EntradaEscopo[];
  }): Promise<{ ok: true } | { ok: false; message: string }>;
  ```

**Regras:**
- `escopo="personalizado"` + `entradas.length === 0` → retorna `{ ok: false, message: "Escolha pelo menos uma empresa ou mude para 'todas'." }` sem tocar no banco.
- `escopo="todas"` → ignora `entradas`, lista as empresas ativas do tenant internamente, materializa N linhas com `regional_id=null`.
- `escopo="personalizado"` → expande via `expandirEntradasParaInsert` (uma linha por empresa quando `regionais="all"` com `regional_id=null`, ou uma linha por regional quando `regionais: string[]`).
- Executa `delete from empresa_members where user_id=? and tenant_id=?` antes do insert.

- [ ] **Step 1: Escrever teste da parte pura `expandirEntradasParaInsert`**

```ts
// lib/auth/empresa-members.test.ts
describe("expandirEntradasParaInsert", () => {
  const base = { tenantId: "t1", userId: "u1", actorId: "a1" };

  it("empresa com regionais 'all' vira 1 linha com regional_id=null", () => {
    const r = expandirEntradasParaInsert({
      ...base,
      entradas: [{ empresa_id: "e1", regionais: "all" }],
    });
    expect(r).toEqual([
      { tenant_id: "t1", user_id: "u1", empresa_id: "e1", regional_id: null, status: "ativo", created_by: "a1" },
    ]);
  });

  it("empresa com N regionais vira N linhas", () => {
    const r = expandirEntradasParaInsert({
      ...base,
      entradas: [{ empresa_id: "e1", regionais: ["r1", "r2"] }],
    });
    expect(r).toHaveLength(2);
    expect(r.map((x) => x.regional_id)).toEqual(["r1", "r2"]);
  });

  it("mescla empresas com modos diferentes", () => {
    const r = expandirEntradasParaInsert({
      ...base,
      entradas: [
        { empresa_id: "e1", regionais: "all" },
        { empresa_id: "e2", regionais: ["r3"] },
      ],
    });
    expect(r).toHaveLength(2);
  });

  it("lista vazia produz 0 linhas", () => {
    const r = expandirEntradasParaInsert({ ...base, entradas: [] });
    expect(r).toEqual([]);
  });
});
```

E para a validação do guard-rail de `escopo="personalizado"` vazio:

```ts
describe("substituirEscopoEmpresaDoUsuario — guard-rails", () => {
  it("retorna erro quando escopo='personalizado' com entradas vazias (não chama o banco)", async () => {
    const service = { from: vi.fn() } as unknown as SupabaseClient;
    const r = await substituirEscopoEmpresaDoUsuario({
      service,
      tenantId: "t1",
      userId: "u1",
      actorId: "a1",
      escopo: "personalizado",
      entradas: [],
    });
    expect(r).toEqual({
      ok: false,
      message: "Escolha pelo menos uma empresa ou mude para 'todas'.",
    });
    expect(service.from).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Rodar os testes e confirmar que falham**

Run: `npm run test -- lib/auth/empresa-members`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar `expandirEntradasParaInsert` e `substituirEscopoEmpresaDoUsuario`**

O corpo de `substituirEscopoEmpresaDoUsuario` é o mesmo da função `atualizarPermissoes` atual ([actions.ts:528-635](../../app/(app)/admin/usuarios/actions.ts#L528)), sem o `revalidatePath`/`revalidateTag`/audit — esses ficam nas actions que chamam o helper. Internamente: `escopo="todas"` consulta `empresas` ativas do tenant, monta `entradas` e cai no caminho de `personalizado`.

- [ ] **Step 4: Rodar os testes e confirmar que passam**

Run: `npm run test -- lib/auth/empresa-members`
Expected: 5/5 PASS.

- [ ] **Step 5: Refatorar `atualizarPermissoes` do admin pra usar o helper**

Em `app/(app)/admin/usuarios/actions.ts`, substituir o corpo entre `const service = createServiceClient();` e o `logAuditEvent` por chamada a `substituirEscopoEmpresaDoUsuario`. Manter `revalidateTag`, `revalidatePath` e audit intactos no caller.

- [ ] **Step 6: Rodar typecheck e lint**

Run: `npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add lib/auth/empresa-members.ts lib/auth/empresa-members.test.ts app/\(app\)/admin/usuarios/actions.ts
git commit -m "refactor(auth): extrai substituirEscopoEmpresaDoUsuario pra helper compartilhado"
```

---

## Task 3: `convidarColaborador` e `vincularColaboradorAProfileExistente` aceitam escopo

**Files:**
- Modify: `app/(app)/rh/colaboradores/actions-acesso.ts`

**Interfaces:**
- Consumes: `substituirEscopoEmpresaDoUsuario` (Task 2).
- Produces:
  ```ts
  // input atualizado
  convidarColaborador(input: {
    colaborador_id: string;
    email: string;
    role: AppRole;
    escopo: "todas" | "personalizado";
    empresas_escolhidas: Array<{ empresa_id: string; regionais: "all" | string[] }>;
  }): Promise<ConvidarResult>;

  vincularColaboradorAProfileExistente(input: {
    colaborador_id: string;
    profile_id: string;
    role: AppRole;
    escopo: "todas" | "personalizado";
    empresas_escolhidas: Array<{ empresa_id: string; regionais: "all" | string[] }>;
    preservar_escopo_existente: boolean;
  }): Promise<Result>;
  ```

**Comportamento:**
- `convidarColaborador`: após `garantirMembershipTenant` e `UPDATE colaboradores`, **se `role !== "administrador"`**, chama `substituirEscopoEmpresaDoUsuario` com as entradas vindas do form. Se role é admin, pula (bypass). Se o helper retornar `{ ok: false }`, propaga como `{ ok: false, codigo: "falha", message: ... }`.
- `vincularColaboradorAProfileExistente`: **se `preservar_escopo_existente === true`**, pula o helper completamente e grava `escopo_preservado: true` no audit. **Se false e `role !== "administrador"`**, chama o helper (substituindo o escopo atual do profile no tenant).
- Audit `colaborador.convite_enviado` e `colaborador.vinculado_a_usuario` ganham `metadata.escopo`, `metadata.empresas_escolhidas` (ou `escopo_preservado` quando couber).
- Zod: validar `escopo` ∈ {"todas","personalizado"} e `empresas_escolhidas` como `Array<{ empresa_id: uuid, regionais: "all" | uuid[] }>`.

- [ ] **Step 1: Atualizar assinatura e body de `convidarColaborador`**

Depois do bloco `// Cria membership` + `// Atualiza colaborador`, adicionar:

```ts
if (roleParsed.data !== "administrador") {
  const res = await substituirEscopoEmpresaDoUsuario({
    service,
    tenantId,
    userId: envio.profile_id,
    actorId: session.profile.id,
    escopo: input.escopo,
    entradas: input.empresas_escolhidas,
  });
  if (!res.ok) {
    return { ok: false, codigo: "falha", message: res.message };
  }
}
```

Adicionar `escopo` e `empresas_escolhidas` no metadata do audit.

- [ ] **Step 2: Atualizar assinatura e body de `vincularColaboradorAProfileExistente`**

Antes do `logAuditEvent`:

```ts
if (!input.preservar_escopo_existente && roleParsed.data !== "administrador") {
  const res = await substituirEscopoEmpresaDoUsuario({
    service,
    tenantId,
    userId: input.profile_id,
    actorId: session.profile.id,
    escopo: input.escopo,
    entradas: input.empresas_escolhidas,
  });
  if (!res.ok) {
    return { ok: false, message: res.message };
  }
}
```

Metadata do audit recebe `escopo_preservado: input.preservar_escopo_existente` + (quando não preservado) `escopo` + `empresas_escolhidas`.

- [ ] **Step 3: Atualizar `vincularColaboradorPorBusca`** (só repassa input, continua delegando)

A chamada manual pela busca do CardAcesso usa os mesmos campos; o modal da busca deve coletá-los (fora do escopo desta task, Task 6 trata).

- [ ] **Step 4: Rodar typecheck e lint**

Run: `npm run typecheck && npm run lint`
Expected: PASS. (Nessa altura, os callers ainda mandam shape antigo; corrigir as duas chamadas na UI na Task 5.)

Se o typecheck falhar por conta do caller (modal), seguir pra Task 5 — a Task 3 e a Task 5 compartilham a assinatura. Alternativa: deixar os novos campos opcionais nesta task e marcá-los obrigatórios ao fim da Task 5. **Escolha deste plano:** tornar obrigatórios já — força o typecheck a travar e evita esquecer, resolvendo na Task 5.

- [ ] **Step 5: Commit (mesmo que typecheck falhe nos callers UI — o conserto é a Task 5)**

```bash
git add app/\(app\)/rh/colaboradores/actions-acesso.ts
git commit -m "feat(rh): convite e vinculação aceitam escopo de empresas"
```

---

## Task 4: Actions `carregarEscopoColaborador` e `atualizarEscopoColaborador`

**Files:**
- Modify: `app/(app)/rh/colaboradores/actions-acesso.ts`

**Interfaces:**
- Consumes: `substituirEscopoEmpresaDoUsuario` (Task 2).
- Produces:
  ```ts
  export type EscopoColaboradorAtual = {
    escopo: "todas" | "personalizado";
    empresas: Array<{ empresaId: string; regionais: "all" | string[] }>;
  };

  carregarEscopoColaborador(input: { colaborador_id: string }):
    Promise<
      | { ok: true; escopo: EscopoColaboradorAtual | null } // null = user_id IS NULL
      | { ok: false; message: string }
    >;

  atualizarEscopoColaborador(input: {
    colaborador_id: string;
    escopo: "todas" | "personalizado";
    empresas_escolhidas: Array<{ empresa_id: string; regionais: "all" | string[] }>;
  }): Promise<Result>;
  ```

**Comportamento:**
- Ambos gate em `rh.colaboradores.editar`. Usam o helper `carregarColaboradorEValidarGate` já existente.
- `carregarEscopoColaborador`: se `colaborador.user_id === null`, retorna `{ ok: true, escopo: null }`. Senão, lê `empresa_members` + `empresas` do tenant (mesma lógica de `carregarPermissoes` do admin — pode reusar código copiando, não exporta do admin pra evitar cruzamento entre `(app)/admin` e `(app)/rh`).
- `atualizarEscopoColaborador`: carrega a role do colaborador em `tenant_members`; se `administrador`, retorna `{ ok: false, message: "Administradores têm acesso a todas as empresas por padrão." }` sem tocar no banco. Se `null` (sem user), retorna erro claro. Caso contrário, chama `substituirEscopoEmpresaDoUsuario`, dispara audit `colaborador.escopo_alterado` com snapshot `de` (antes do delete, lido via helper carregar) e `para`, `revalidatePath` + `revalidateTag("user-permissions:<user_id>")`.

- [ ] **Step 1: Adicionar `EscopoColaboradorAtual` em `lib/types.ts`**

- [ ] **Step 2: Implementar `carregarEscopoColaborador`**

Mesma estrutura da leitura de `carregarPermissoes` do admin ([actions.ts:456-512](../../app/(app)/admin/usuarios/actions.ts#L456-L512)), com o gate RH e o atalho `null` quando `user_id IS NULL`.

- [ ] **Step 3: Implementar `atualizarEscopoColaborador`**

Fluxo:
1. `carregarColaboradorEValidarGate`.
2. Se `user_id` null → erro.
3. Lê role em `tenant_members`; se admin → bloqueia com mensagem do spec.
4. Lê snapshot `de` via `carregarEscopoColaborador` (reuso interno).
5. Chama `substituirEscopoEmpresaDoUsuario`.
6. Lê snapshot `para` pra audit.
7. Audit `colaborador.escopo_alterado` com `{ de, para, actor_user_id }`.
8. `revalidatePath` + `revalidateTag`.

- [ ] **Step 4: Teste de smoke (manual via dev server)**

Sem teste automatizado — as actions dependem de Supabase real. Deixar isso pra Task 6 (verificação end-to-end). Confirmar que typecheck/lint passam:

Run: `npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/\(app\)/rh/colaboradores/actions-acesso.ts lib/types.ts
git commit -m "feat(rh): actions pra carregar e atualizar escopo de empresas do colaborador"
```

---

## Task 5: UI do convite — modal com editor + banner profile existente

**Files:**
- Modify: `app/(app)/rh/colaboradores/[id]/page.tsx`
- Modify: `app/(app)/rh/colaboradores/[id]/modal-convidar-acesso.tsx`
- Modify: `app/(app)/rh/colaboradores/[id]/card-acesso.tsx` (só pra passar props novas pro modal — o botão de edição vem na Task 6)

**Interfaces:**
- Consumes: `convidarColaborador`, `vincularColaboradorAProfileExistente` (Task 3). `inferirEscopoInicialColaborador` (Task 1). `AcessoEmpresasEditor` ([app/(app)/admin/usuarios/acesso-empresas-editor.tsx](../../app/(app)/admin/usuarios/acesso-empresas-editor.tsx)).
- Produces: `ModalConvidarAcesso` com nova prop API:
  ```ts
  type Props = {
    colaboradorId: string;
    emailInicial: string;
    empresas: Pick<Empresa, "id" | "razao_social" | "nome_fantasia">[];
    regionais: Pick<Regional, "id" | "nome" | "empresa_id">[];
    escopoInicial: EscopoDefault;
    onFechar: () => void;
    onSucesso: () => void;
  };
  ```

- [ ] **Step 1: Atualizar `page.tsx` do colaborador — queries no `Promise.all`**

Adicionar ao `Promise.all` existente:
- `service.from("empresas").select("id, razao_social, nome_fantasia").eq("tenant_id", tenantId).eq("ativo", true)`
- `service.from("regionais").select("id, nome, empresa_id").eq("tenant_id", tenantId).eq("ativo", true)`
- `inferirEscopoInicialColaborador({ supabase, colaboradorId, tenantId })`

Passar como props pro `CardAcesso` → `ModalConvidarAcesso`.

- [ ] **Step 2: Atualizar props do `CardAcesso` pra receber e repassar `empresas`, `regionais`, `escopoInicial`**

Só repassa. O botão de edição e `escopoAtual` ficam pra Task 6.

- [ ] **Step 3: Alterar `ModalConvidarAcesso` — renderizar `AcessoEmpresasEditor`**

- Importar `AcessoEmpresasEditor`, `AcessoEscopo`, `AcessoEmpresa` de `app/(app)/admin/usuarios/acesso-empresas-editor`.
- Estado novo:
  ```ts
  const [escopo, setEscopo] = React.useState<AcessoEscopo>(escopoInicial.escopo);
  const [empresasEscolhidas, setEmpresasEscolhidas] = React.useState<AcessoEmpresa[]>(escopoInicial.empresas);
  ```
- Render do editor **abaixo** do Select de role e **acima** da caixinha "O colaborador vai receber um email...".
- Esconder o bloco inteiro quando `role === "administrador"` + texto curto "Administrador tem acesso a todas as empresas por padrão."
- Submit: passar `escopo` + `empresas_escolhidas` (map `empresaId` → `empresa_id`) na chamada `convidarColaborador`.

- [ ] **Step 4: Fluxo profile-existente — banner + botão "Manter acesso atual"**

Quando `emailJaExiste`, trocar a área âmbar existente por:

```
┌─────────────────────────────────────────────────────┐
│ ⚠ Esse email já tem conta no sistema (<Nome>).     │
│                                                     │
│ ⚠ O acesso a empresas desse usuário será          │
│   redefinido para o escolhido acima.              │
│                                                     │
│ [Vincular e redefinir]   [Manter acesso atual]     │
│ [Trocar email]                                     │
└─────────────────────────────────────────────────────┘
```

O `AcessoEmpresasEditor` continua renderizado **acima** desse bloco (não é escondido).

Ações:
- "Vincular e redefinir" → `vincularColaboradorAProfileExistente({ ..., escopo, empresas_escolhidas, preservar_escopo_existente: false })`.
- "Manter acesso atual" → `vincularColaboradorAProfileExistente({ ..., escopo, empresas_escolhidas, preservar_escopo_existente: true })`. (O `escopo`/`empresas_escolhidas` é ignorado pela action quando `preservar=true`, mas enviar não dói.)

- [ ] **Step 5: Teste manual no dev server**

Run: `npm run dev` e abrir `/rh/colaboradores/<id>` de um colaborador sem user_id. Validar:
1. Convidar com role=colaborador, escopo=todas → confere que `empresa_members` tem N linhas com `regional_id=null`.
2. Convidar com role=administrador → confere que `empresa_members` fica vazio pra esse user_id.
3. Convidar com email que já existe + "Vincular e redefinir" → confere que `empresa_members` foi substituído.
4. Convidar com email que já existe + "Manter acesso atual" → confere que `empresa_members` ficou como estava.
5. Colaborador com alocação ativa em 1 empresa → confere que o editor abre já marcando essa empresa.

- [ ] **Step 6: Rodar typecheck, lint e build**

Run: `npm run typecheck && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add app/\(app\)/rh/colaboradores/\[id\]/page.tsx app/\(app\)/rh/colaboradores/\[id\]/modal-convidar-acesso.tsx app/\(app\)/rh/colaboradores/\[id\]/card-acesso.tsx
git commit -m "feat(rh): modal de convite com escopo de empresas e opt-out de redefinição"
```

---

## Task 6: Botão "Editar acesso a empresas" + modal de edição

**Files:**
- Create: `app/(app)/rh/colaboradores/[id]/modal-editar-escopo.tsx`
- Modify: `app/(app)/rh/colaboradores/[id]/card-acesso.tsx`
- Modify: `app/(app)/rh/colaboradores/[id]/page.tsx` (adicionar query de `carregarEscopoColaborador` ao `Promise.all`)

**Interfaces:**
- Consumes: `carregarEscopoColaborador`, `atualizarEscopoColaborador` (Task 4). `AcessoEmpresasEditor`.
- Produces:
  ```ts
  // modal-editar-escopo.tsx
  type Props = {
    colaboradorId: string;
    empresas: Pick<Empresa, "id" | "razao_social" | "nome_fantasia">[];
    regionais: Pick<Regional, "id" | "nome" | "empresa_id">[];
    escopoAtual: EscopoColaboradorAtual;
    onFechar: () => void;
    onSucesso: () => void;
  };
  export function ModalEditarEscopoAcesso(props: Props): JSX.Element;
  ```

- [ ] **Step 1: Criar `ModalEditarEscopoAcesso`**

Dialog com título "Editar acesso a empresas", `AcessoEmpresasEditor` como único corpo, botões "Cancelar" e "Salvar". Submit chama `atualizarEscopoColaborador`. Em erro, toast/caixa vermelha igual à padrão do modal de convite.

- [ ] **Step 2: Atualizar `page.tsx` — carregar escopo atual**

Adicionar `carregarEscopoColaborador({ colaborador_id })` ao `Promise.all`. Passar `escopoAtual` pro `CardAcesso`.

- [ ] **Step 3: Atualizar `CardAcesso` — botão novo + wiring do modal**

- Nova prop: `escopoAtual: EscopoColaboradorAtual | null`.
- Novo estado: `const [modalEditarEscopo, setModalEditarEscopo] = React.useState(false);`
- Render do botão "Editar acesso a empresas" no estado `vinculado`:
  - Se `roleAtual === "administrador"`: botão **visível e desabilitado** com tooltip (`title`) "Administradores têm acesso a todas as empresas por padrão.".
  - Caso contrário: habilitado, `onClick={() => setModalEditarEscopo(true)}`.
- Renderizar `<ModalEditarEscopoAcesso />` quando `modalEditarEscopo === true`.

- [ ] **Step 4: Teste manual no dev server**

Run: `npm run dev` e, em `/rh/colaboradores/<id>` de colaborador vinculado não-admin:
1. Clicar "Editar acesso a empresas" → confere que o modal abre com o estado atual pré-selecionado.
2. Trocar pra personalizado + escolher 1 empresa → salvar → confere `empresa_members` atualizado.
3. Tentar salvar `personalizado` sem empresas escolhidas → confere mensagem de erro do guard-rail.
4. Em colaborador vinculado com role `administrador`: confere botão desabilitado + tooltip.

- [ ] **Step 5: Rodar typecheck, lint, build**

Run: `npm run typecheck && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add app/\(app\)/rh/colaboradores/\[id\]/modal-editar-escopo.tsx app/\(app\)/rh/colaboradores/\[id\]/card-acesso.tsx app/\(app\)/rh/colaboradores/\[id\]/page.tsx
git commit -m "feat(rh): botão e modal de edição do escopo de empresas pós-convite"
```

---

## Verificação final (após as 6 tasks)

- [ ] Rodar `npm run typecheck && npm run lint && npm run build` uma última vez.
- [ ] Verificar pelo Supabase MCP se `empresa_members` tem as linhas esperadas depois do convite de teste.
- [ ] Confirmar no painel `/admin/usuarios` que o fluxo admin continua funcional (regressão da Task 2).
- [ ] Rodar `npm run test -- lib/auth` pra confirmar os testes das Tasks 1 e 2 em verde.
