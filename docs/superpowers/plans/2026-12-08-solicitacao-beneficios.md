# Solicitação de benefícios pelo colaborador — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Colaborador solicita benefício pelo próprio perfil (titular ou com dependentes), RH aprova no módulo de benefícios, aprovação materializa vínculo + dependente.

**Architecture:** Nova tabela `solicitacao_beneficio` + `solicitacao_beneficio_dependente` com RLS. RPC `aprovar_solicitacao_beneficio` cria `colaborador_beneficio` e materializa dependente novo em `dependentes`. UI segue padrão do fluxo de férias (Dialog modal + tab badge + UPDATE status). CardBeneficios do perfil deixa de ser placeholder e passa a refletir vínculos ativos.

**Tech Stack:** Next.js App Router (server components + server actions), React, TypeScript, Supabase (Postgres + RLS + RPC), shadcn/ui (Dialog, Select, Checkbox, Textarea, DatePicker), React Hook Form + Zod.

**Spec:** [docs/superpowers/specs/2026-12-08-solicitacao-beneficios-design.md](../specs/2026-12-08-solicitacao-beneficios-design.md)

## Global Constraints

- **Fluxo de banco MCP.** Toda migration é versionada em `supabase/migrations/`, aplicada via `apply_migration`, conferida via MCP e commitada junto do código que depende dela. Ver [docs/FLUXO-BANCO.md].
- **PII fake em migração/código/fixture.** CPF de teste: `111.444.777-35` (DV válido) ou `190.000.NNN-00`. Nunca CPF real. Hook `scripts/check-pii.sh` bloqueia commit com dado real.
- **Toda tabela operacional:** `tenant_id uuid references tenants(id) on delete restrict`, RLS habilitada, policies com `is_tenant_admin(tenant_id) or is_tenant_rh(tenant_id) [or is_colaborador_proprio(colaborador_id)]`, `grant select/insert/update to authenticated`, `revoke all from anon`.
- **Tipos à mão.** `lib/types.ts` é escrito à mão; nenhum tipo gerado. Toda mudança de coluna/enum visível no front atualiza o tipo no mesmo commit.
- **Ortografia pt-BR correta em toda string visível.** Com acentos, cedilha, til. Vale para labels, placeholders, botões, toasts, empty states.
- **Performance.** Queries independentes em `Promise.all`. Sem embed pesado só para contar (`qtde_dependentes` via subquery `count`). `revalidatePath` nas rotas afetadas por cada mutation.
- **Padrão de action.** `"use server"` + `requireSession()` + `createClient()` + validação Zod + `logAuditEvent(acao, metadata)` + retorno `{ ok: true, id? } | { ok: false, message }`.
- **Projeto não tem test runner.** Verificação por `pnpm typecheck`, `pnpm lint`, `pnpm build`, MCP para banco, browser para UI. Os "passos de teste" neste plano refletem isso.

## Review Focus

1. **Colaborador tenta criar solicitação para outro colaborador** (payload adulterado). RLS INSERT deve bloquear via `with check (is_colaborador_proprio(colaborador_id) and status = 'pendente')`. Coberto no teste de policy da Task 1.
2. **Dois aprovadores aprovam a mesma solicitação simultaneamente.** RPC deve checar `status = 'pendente'` antes do UPDATE e abortar com mensagem clara. Coberto no teste da RPC na Task 2.
3. **Benefício de outro tenant** (payload com `beneficio_id` cross-tenant). RPC deve validar `beneficios.tenant_id = solicitacao.tenant_id`. Coberto no teste da RPC na Task 2.
4. **CPF de dependente com DV inválido.** Action `solicitarBeneficio` valida com helper já existente (`lib/utils/cpf.ts` ou equivalente usado no `modal-novo-dependente.tsx`); retorna `{ ok: false, message }`. Coberto na Task 4.
5. **Aprovação com `data_inicio` retroativo (antes da próxima competência).** Permitido pelo banco — às vezes há decisão comercial de cobrir retroativo. Mas a UI mostra um aviso quando a data fica em mês já fechado de benefício. Coberto na Task 8.

---

### Task 1: Migration — schema das tabelas de solicitação + RLS

**Files:**
- Create: `supabase/migrations/20261208010001_solicitacao_beneficio.sql`

**Interfaces:**
- Produces: enum `solicitacao_beneficio_status`; tabelas `solicitacao_beneficio` e `solicitacao_beneficio_dependente` conforme [design §Schema novo](../specs/2026-12-08-solicitacao-beneficios-design.md).

- [ ] **Step 1: Escrever a migration**

Topo da migration: comentário com o racional (3-4 linhas citando o design doc e o par de tabelas que materializa). Conteúdo:

- `create type solicitacao_beneficio_status as enum ('pendente', 'aprovada', 'recusada', 'cancelada');`
- `create table public.solicitacao_beneficio (...)` com todas as colunas do design doc, FKs, trigger de `updated_at`.
- `create table public.solicitacao_beneficio_dependente (...)` com check XOR `sbd_xor_dep`.
- Índices: `idx_solb_tenant`, `idx_solb_colaborador`, `idx_solb_status` (partial where status='pendente'), `idx_sbd_solicitacao`.
- `alter table ... enable row level security` nas duas.
- Policies conforme [design §RLS](../specs/2026-12-08-solicitacao-beneficios-design.md): SELECT (admin/rh/próprio), INSERT (próprio + pendente), UPDATE RH + exceção de cancelamento próprio, nenhum DELETE.
- `grant select, insert, update on public.solicitacao_beneficio, public.solicitacao_beneficio_dependente to authenticated;`
- `revoke all on public.solicitacao_beneficio, public.solicitacao_beneficio_dependente from anon;`

- [ ] **Step 2: Aplicar via MCP**

Use `apply_migration` do Supabase MCP com o conteúdo da migration.

- [ ] **Step 3: Conferir via MCP que aplicou**

Rodar via `execute_sql`:
- `select policyname, cmd, qual, with_check from pg_policies where tablename in ('solicitacao_beneficio', 'solicitacao_beneficio_dependente');` → esperar 4 policies na primeira (SELECT, INSERT, UPDATE RH, UPDATE cancelamento próprio) e 2-3 na segunda.
- `select has_table_privilege('authenticated', 'public.solicitacao_beneficio', 'select');` → `true`.
- `select has_table_privilege('anon', 'public.solicitacao_beneficio', 'select');` → `false`.
- `select conname from pg_constraint where conrelid = 'public.solicitacao_beneficio_dependente'::regclass and contype = 'c';` → `sbd_xor_dep` presente.

- [ ] **Step 4: Teste de RLS (via psql impersonando usuário colaborador)**

Via MCP `execute_sql` com `set role authenticated; set request.jwt.claims = '{"sub":"<uuid-de-user-colaborador>"}'`:
- Tentar `insert into solicitacao_beneficio (...) values (<colaborador_id de OUTRO user>, ...)` → esperar violação de policy "new row violates row-level security policy".
- Tentar inserir para si mesmo com status `aprovada` → esperar violação.
- Inserir válido para si mesmo com status `pendente` → esperar sucesso.

Se o ambiente de MCP não permitir impersonar auth, registrar este teste como pendente e cobrir no teste de browser da Task 6.

- [ ] **Step 5: Commitar migration**

```bash
git add supabase/migrations/20261208010001_solicitacao_beneficio.sql
git commit -m "feat(beneficios): schema de solicitacao_beneficio (titular + dependentes)"
```

---

### Task 2: RPC `aprovar_solicitacao_beneficio` + migration

**Files:**
- Create: `supabase/migrations/20261208010002_rpc_aprovar_solicitacao_beneficio.sql`

**Interfaces:**
- Consumes: tabelas da Task 1; tabelas existentes `colaborador_beneficio`, `colaborador_beneficio_dependente`, `dependentes`, `beneficios`.
- Produces: `aprovar_solicitacao_beneficio(p_solicitacao_id uuid, p_modo_custeio beneficio_modo_custeio, p_data_inicio date, p_observacao_rh text default null) returns jsonb` (SECURITY DEFINER).

- [ ] **Step 1: Escrever a migration com a RPC**

Topo: comentário citando o design doc. Função SECURITY DEFINER com `set search_path = public`:
1. Carrega a solicitação com `select ... into v_solicitacao from solicitacao_beneficio where id = p_solicitacao_id`.
2. Valida: `v_solicitacao is not null`; `v_solicitacao.status = 'pendente'`; caller é `is_tenant_admin(v_solicitacao.tenant_id) or is_tenant_rh(v_solicitacao.tenant_id)`; o `beneficios.tenant_id` bate com `v_solicitacao.tenant_id` (bloqueia cross-tenant).
3. Para cada linha de `solicitacao_beneficio_dependente` onde `dependente_id is null`: `insert into dependentes (tenant_id, colaborador_id, nome, cpf, data_nascimento, parentesco, data_inicio) values (v_solicitacao.tenant_id, v_solicitacao.colaborador_id, ..., p_data_inicio) returning id` — guarda os ids numa tabela temp ou array.
4. `insert into colaborador_beneficio (tenant_id, colaborador_id, beneficio_id, modo_custeio, data_inicio, created_by) values (..., p_modo_custeio, p_data_inicio, auth.uid()) returning id into v_vinculo_id`.
5. Para cada dependente (referenciado via `dependente_id` + materializado agora): `insert into colaborador_beneficio_dependente (colaborador_beneficio_id, dependente_id, data_inicio) values (v_vinculo_id, ..., p_data_inicio)`.
6. `update solicitacao_beneficio set status='aprovada', modo_custeio_aprovado=p_modo_custeio, data_inicio_aprovado=p_data_inicio, observacao_rh=p_observacao_rh, resolvido_por=auth.uid(), resolvido_em=now() where id=p_solicitacao_id`.
7. Retorna `jsonb_build_object('ok', true, 'vinculo_id', v_vinculo_id)`.

Erros: usa `raise exception` com mensagem clara ("Solicitação não está pendente", "Sem permissão", "Benefício de outro tenant", "Colaborador já tem vínculo ativo neste plano"). A transação implícita faz rollback total.

Grants: `grant execute on function public.aprovar_solicitacao_beneficio(uuid, beneficio_modo_custeio, date, text) to authenticated;` e `revoke` de `anon, public`.

- [ ] **Step 2: Aplicar via MCP** (`apply_migration`).

- [ ] **Step 3: Conferir existência**

Via MCP `execute_sql`: `select proname, prosecdef from pg_proc where proname = 'aprovar_solicitacao_beneficio';` → `prosecdef = true`.

- [ ] **Step 4: Teste de aprovação feliz**

Via `execute_sql`:
- Inserir uma solicitação de teste (`insert into solicitacao_beneficio ...` com `set role` de RH, ou via service role).
- Chamar `select aprovar_solicitacao_beneficio('<id>', 'rateado', '2027-01-01', null);`.
- Verificar: `solicitacao_beneficio.status = 'aprovada'`, `colaborador_beneficio` tem novo vínculo, `dependentes` tem a linha nova (se havia payload), `colaborador_beneficio_dependente` tem a ligação.
- Limpar os registros de teste.

- [ ] **Step 5: Teste de aprovação dupla (race condition)**

Aprovar a mesma solicitação de novo → esperar `raise exception "Solicitação não está pendente"`.

- [ ] **Step 6: Teste de cross-tenant**

Criar solicitação com `beneficio_id` de outro tenant → `aprovar_solicitacao_beneficio` deve lançar exceção "Benefício de outro tenant".

- [ ] **Step 7: Commitar migration**

```bash
git add supabase/migrations/20261208010002_rpc_aprovar_solicitacao_beneficio.sql
git commit -m "feat(beneficios): RPC aprovar_solicitacao_beneficio (SECURITY DEFINER)"
```

---

### Task 3: Tipos + queries de leitura

**Files:**
- Modify: `lib/types.ts` — adicionar tipos de solicitação.
- Create: `lib/queries/solicitacao-beneficio.ts`
- Modify: `lib/queries/beneficios.ts` — adicionar `listarBeneficiosDisponiveisParaSolicitacao`.

**Interfaces:**
- Consumes: schema da Task 1; `BeneficioModoCusteio`, `BeneficioTipo`, tipos já em `lib/types.ts`.
- Produces:
  - Tipos: `SolicitacaoBeneficioStatus`, `SolicitacaoBeneficio`, `SolicitacaoBeneficioDependente` (união discriminada por `dependente_id === null`).
  - `listarSolicitacoesDoColaborador(tenantId: string, colaboradorId: string, opts?: { apenasRecentes?: boolean }): Promise<Array<SolicitacaoBeneficioLista>>`
  - `listarSolicitacoesDoTenant(tenantId: string, opts?: { status?: SolicitacaoBeneficioStatus[] }): Promise<Array<SolicitacaoBeneficioLista>>`
  - `contarPendentes(tenantId: string): Promise<number>`
  - `carregarSolicitacaoCompleta(id: string, tenantId: string): Promise<SolicitacaoBeneficioCompleta | null>`
  - `listarBeneficiosDisponiveisParaSolicitacao(tenantId: string, colaboradorId: string): Promise<Array<{ id: string; nome: string; operadora: string; tipo: BeneficioTipo }>>`

Shape sugerido de `SolicitacaoBeneficioLista`: `{ id, colaborador_id, colaborador_nome, beneficio_nome, beneficio_tipo, status, qtde_dependentes, created_at, resolvido_em }`. Shape de `SolicitacaoBeneficioCompleta` adiciona `observacao_colaborador`, `motivo_recusa`, `modo_custeio_aprovado`, `data_inicio_aprovado`, e `dependentes: Array<{ nome, cpf, data_nascimento, parentesco, origem: 'existente' | 'novo' }>`.

- [ ] **Step 1: Adicionar tipos em `lib/types.ts`**

Copiar os blocos de tipo do design doc §Tipos, mantendo a união discriminada e os campos nullable corretos.

- [ ] **Step 2: Criar `lib/queries/solicitacao-beneficio.ts`**

Quatro funções exportadas. Cada uma recebe `supabase = createClient()` (ou cria internamente conforme padrão de `lib/queries/beneficios.ts`). Usa `Promise.all` quando puxa dados agregados (nome do colaborador vem de embed com `colaboradores(nome)` e nome do plano de `beneficios(nome, tipo)`). Contar dependentes via subquery count no `select`, não embed.

- [ ] **Step 3: Adicionar `listarBeneficiosDisponiveisParaSolicitacao` em `lib/queries/beneficios.ts`**

Query: `select id, nome, operadora, tipo from beneficios where tenant_id = $1 and ativo = true and id not in (select beneficio_id from colaborador_beneficio where colaborador_id = $2 and data_fim is null) order by tipo, operadora, nome`.

- [ ] **Step 4: Verificar com typecheck**

```bash
pnpm typecheck
```

Esperado: 0 erros. (Se faltar algum campo no tipo, aqui estoura.)

- [ ] **Step 5: Commit**

```bash
git add lib/types.ts lib/queries/solicitacao-beneficio.ts lib/queries/beneficios.ts
git commit -m "feat(beneficios): tipos e queries de solicitacao"
```

---

### Task 4: Server actions (criar, cancelar, recusar, aprovar)

**Files:**
- Create: `app/(app)/rh/beneficios/solicitacoes/actions.ts`
- Modify: `lib/auth/audit.ts` — adicionar as 4 ações no union `AuditAction` (`beneficio_solicitacao.criada|aprovada|recusada|cancelada`).

**Interfaces:**
- Consumes: Task 2 (RPC `aprovar_solicitacao_beneficio`); Task 3 (queries); `requireSession`, `createClient`, `logAuditEvent`.
- Produces:
  - `solicitarBeneficio(payload: SolicitarBeneficioPayload): Promise<ActionResult>`
  - `aprovarSolicitacaoBeneficio(id: string, modoCusteio: BeneficioModoCusteio, dataInicio: string, observacaoRh?: string): Promise<ActionResult>`
  - `recusarSolicitacaoBeneficio(id: string, motivo: string): Promise<ActionResult>`
  - `cancelarSolicitacaoBeneficio(id: string): Promise<ActionResult>`

Payload de `solicitarBeneficio`:
```ts
type SolicitarBeneficioPayload = {
  beneficio_id: string;
  observacao?: string;
  dependentes: Array<
    | { dependente_id: string }
    | { nome: string; cpf: string; data_nascimento: string; parentesco: string; observacao?: string }
  >;
};
```

- [ ] **Step 1: Declarar as ações de auditoria em `lib/auth/audit.ts`**

Adicionar ao union `AuditAction`: `"beneficio_solicitacao.criada" | "beneficio_solicitacao.aprovada" | "beneficio_solicitacao.recusada" | "beneficio_solicitacao.cancelada"`.

- [ ] **Step 2: Criar `actions.ts` com Zod schemas e as 4 funções**

Topo: `"use server"`, imports de `requireSession`, `createClient`, `logAuditEvent`, `z`, helper CPF (`validarCpf` do mesmo util que `modal-novo-dependente.tsx` usa). Copiar o padrão de `assertRh` de `app/(app)/rh/ferias/actions.ts:40-45`.

Schema Zod do payload de `solicitarBeneficio` reflete a união dos dependentes. Cada campo de CPF passa por `.refine(validarCpf, 'CPF inválido')`.

`solicitarBeneficio`:
- `requireSession()` → pega `user_id` e `tenant_id`.
- Resolve `colaborador_id` via `select id from colaboradores where user_id = $1 and tenant_id = $2`. Se null → `{ ok: false, message: "Usuário logado não é colaborador deste tenant." }`.
- Valida payload com Zod.
- Para cada dependente novo, consulta `select id, colaborador_id from dependentes where tenant_id = $1 and cpf = $2`:
  - Mesmo colaborador → `{ ok: false, message: "Você já tem um dependente cadastrado com este CPF. Selecione-o na lista em vez de criar um novo." }`.
  - Outro colaborador → `{ ok: false, message: "Este CPF já está cadastrado como dependente de outro colaborador. Fale com o RH." }`.
- `insert into solicitacao_beneficio` + N `insert into solicitacao_beneficio_dependente` (batch).
- `logAuditEvent("beneficio_solicitacao.criada", { solicitacao_id, beneficio_id, qtde_dependentes })`.
- `revalidatePath("/perfil")` + `revalidatePath("/rh/beneficios")`.
- `return { ok: true, id: solicitacao_id }`.

`aprovarSolicitacaoBeneficio`: `assertRh`; chama a RPC via `supabase.rpc("aprovar_solicitacao_beneficio", { p_solicitacao_id, p_modo_custeio, p_data_inicio, p_observacao_rh })`; se `error` → `{ ok: false, message: error.message }`; audit; revalidate; return.

`recusarSolicitacaoBeneficio`: `assertRh`; `update solicitacao_beneficio set status='recusada', motivo_recusa=motivo, resolvido_por=session.user_id, resolvido_em=now() where id=$1 and status='pendente'`; checa `count = 1`; audit; revalidate.

`cancelarSolicitacaoBeneficio`: NÃO é `assertRh`; depende de RLS para garantir que só o próprio colaborador cancela. `update solicitacao_beneficio set status='cancelada', resolvido_em=now() where id=$1 and status='pendente'`; se `count = 0` → `{ ok: false, message: "Solicitação não pode ser cancelada." }`; audit; revalidate.

- [ ] **Step 3: Typecheck**

```bash
pnpm typecheck
```

- [ ] **Step 4: Commit**

```bash
git add app/\(app\)/rh/beneficios/solicitacoes/actions.ts lib/auth/audit.ts
git commit -m "feat(beneficios): server actions de solicitacao (criar, aprovar, recusar, cancelar)"
```

---

### Task 5: Religar `CardBeneficios` do perfil + seção "Solicitações em análise"

**Files:**
- Modify: `app/(app)/perfil/card-beneficios.tsx`
- Modify: `app/(app)/perfil/page.tsx` — adicionar carregamento das solicitações no `Promise.all` do server component.

**Interfaces:**
- Consumes: `resumoBeneficiosDoColaborador` (já existe), `listarSolicitacoesDoColaborador` da Task 3.
- Produces: `CardBeneficios` agora recebe `{ resumo: BeneficiosResumo | null; solicitacoes: Array<SolicitacaoBeneficioLista> }`.

- [ ] **Step 1: Server component — carregar solicitações**

Em `app/(app)/perfil/page.tsx`, junto do `Promise.all` que já puxa `resumo`, adicionar `listarSolicitacoesDoColaborador(tenantId, colaboradorId, { apenasRecentes: true })`. Passar como prop `solicitacoes` para `<CardBeneficios />`.

- [ ] **Step 2: Modificar `CardBeneficios`**

- Remover o early return com placeholder quando `resumo === null || vinculos.length === 0`.
- Sempre renderiza o `CardBase` com título "Benefícios" e ícone `HeartPulse`.
- **Header do card:** adicionar botão `Solicitar benefício` (padrão visual: `Button` com ícone `Plus`, mesmo estilo do botão de férias) que controla `open` de um `SolicitarBeneficioModal` (Task 6).
- **Corpo:**
  - Se `resumo && vinculos.length > 0`: renderiza lista de planos + dependentes + breakdown (comportamento atual).
  - Se `resumo === null || vinculos.length === 0`: linha curta "Você ainda não tem benefícios ativos."
  - Seção "Solicitações em análise": filtra `solicitacoes` por `status = 'pendente'`. Para cada, linha com ícone de relógio, nome do plano, "Pedido em DD/MM/AAAA", e botão `Cancelar` (dispara `cancelarSolicitacaoBeneficio` via client action + `router.refresh()`).
  - Seção "Resolvidas recentemente": filtra `status in ('aprovada', 'recusada')` dos últimos 30 dias. Linha com ícone de check/x, nome do plano, status, e — se recusada — motivo em texto menor.

- [ ] **Step 3: Verificação visual**

Rodar `pnpm dev`, entrar em `/perfil` logado como colaborador. Verificar:
- Card aparece mesmo sem benefícios (hoje era placeholder).
- Botão "Solicitar benefício" está visível no header.
- Com solicitação pendente de teste no banco, aparece na seção "Solicitações em análise" e botão Cancelar funciona.

- [ ] **Step 4: Typecheck e lint**

```bash
pnpm typecheck && pnpm lint
```

- [ ] **Step 5: Commit**

```bash
git add app/\(app\)/perfil/card-beneficios.tsx app/\(app\)/perfil/page.tsx
git commit -m "feat(perfil/beneficios): religa card ao dado real + secao de solicitacoes"
```

---

### Task 6: Modal wizard "Solicitar benefício" (perfil)

**Files:**
- Create: `app/(app)/perfil/solicitar-beneficio-modal.tsx`
- Modify: `app/(app)/perfil/page.tsx` — passar `beneficiosDisponiveis` e `dependentesExistentes` como props para o card.
- Modify: `app/(app)/perfil/card-beneficios.tsx` — importar e montar o modal, controle de `open`.

**Interfaces:**
- Consumes: `listarBeneficiosDisponiveisParaSolicitacao` (Task 3), query para dependentes existentes do colaborador (reaproveitar `listarDependentesDoColaborador` já em `lib/queries/beneficios.ts`), `solicitarBeneficio` (Task 4).
- Produces: `<SolicitarBeneficioModal open onClose beneficiosDisponiveis dependentesExistentes />`.

- [ ] **Step 1: Puxar listas no server component**

Em `page.tsx`, adicionar ao `Promise.all`: `listarBeneficiosDisponiveisParaSolicitacao` e `listarDependentesDoColaborador`. Passar para `<CardBeneficios />`, que repassa ao modal.

- [ ] **Step 2: Montar o modal — estrutura e wizard**

Componente cliente (`"use client"`). Dialog shadcn com `max-w-3xl` e `max-h-[85vh] overflow-hidden`; wrapper com `flex flex-col h-[640px]` e `overflow-auto` no corpo. Indicador de passo no topo (1/2 ou chips "Plano" → "Dependentes" com destaque no atual). Estado local:
```ts
const [step, setStep] = useState<1 | 2>(1);
const [beneficioId, setBeneficioId] = useState<string | null>(null);
const [observacao, setObservacao] = useState("");
const [incluirDependentes, setIncluirDependentes] = useState(false);
const [dependentesExistentesSelecionados, setDependentesExistentesSelecionados] = useState<Set<string>>(new Set());
const [dependentesNovos, setDependentesNovos] = useState<Array<DependenteNovoForm>>([]);
const [enviando, setEnviando] = useState(false);
const [erro, setErro] = useState<string | null>(null);
```

- [ ] **Step 3: Passo 1 — Select de plano**

Agrupamento por `tipo` (Saúde / Odontológico) usando `SelectGroup` + `SelectLabel`. Cada option mostra `operadora - nome`. `Textarea` opcional "Observação para o RH" abaixo.

Validação para avançar: `beneficioId !== null`. Botão "Próximo" desabilitado até lá.

- [ ] **Step 4: Passo 2 — quem entra no plano**

Radio "Só eu (titular)" / "Incluir dependentes". Se o segundo:
- Lista `dependentesExistentes` com checkbox por linha, mostrando `nome · parentesco · idade (calculada a partir de data_nascimento)`. Se dependente está com `ativo = false` ou `data_fim` preenchido, mostrar badge "Inativo — será reincluído".
- Botão "+ Cadastrar novo dependente" empilha um mini-form inline com: `nome` (input), `cpf` (input com máscara de `000.000.000-00`, reaproveitar máscara de `modal-novo-dependente.tsx`), `data_nascimento` (DatePicker), `parentesco` (Select: "Cônjuge", "Filho(a)", "Pai/Mãe", "Outro"). Botão "Remover" ao lado de cada mini-form.
- Validação para enviar: se "Incluir dependentes" marcado, pelo menos 1 (existente ou novo); cada novo com todos os campos preenchidos e CPF com DV válido (validação cliente usando o mesmo util do `validarCpf`).

- [ ] **Step 5: Submit**

Monta `SolicitarBeneficioPayload`:
```ts
const payload = {
  beneficio_id: beneficioId!,
  observacao: observacao || undefined,
  dependentes: incluirDependentes ? [
    ...Array.from(dependentesExistentesSelecionados).map(id => ({ dependente_id: id })),
    ...dependentesNovos,
  ] : [],
};
```
`setEnviando(true)`; chama `solicitarBeneficio(payload)`; se `ok` → `onClose()` + `router.refresh()`; se não → `setErro(res.message)`.

- [ ] **Step 6: Verificação visual**

Em `/perfil`:
- Clicar "Solicitar benefício" → modal abre.
- Selecionar plano → avança.
- "Só eu" → envia, solicitação aparece na seção "Solicitações em análise".
- "Incluir dependentes" + dependente existente → envia, aparece em "Solicitações em análise" com badge de qtde.
- "Incluir dependentes" + novo → envia, solicitação criada; dependente NÃO aparece em `dependentes` ainda (confirmar via MCP: só vai aparecer após aprovação).
- Tentar enviar novo com CPF repetido do próprio colaborador → erro "Você já tem um dependente cadastrado com este CPF".

- [ ] **Step 7: Typecheck, lint, build**

```bash
pnpm typecheck && pnpm lint && pnpm build
```

- [ ] **Step 8: Commit**

```bash
git add app/\(app\)/perfil/solicitar-beneficio-modal.tsx app/\(app\)/perfil/card-beneficios.tsx app/\(app\)/perfil/page.tsx
git commit -m "feat(perfil/beneficios): modal wizard de solicitacao (titular + dependentes)"
```

---

### Task 7: Tab "Solicitações" em `/rh/beneficios` — listagem

**Files:**
- Modify: `app/(app)/rh/beneficios/page.tsx` — adicionar tab "Solicitações" com badge de pendentes.
- Create: `app/(app)/rh/beneficios/solicitacoes/page.tsx`
- Create: `app/(app)/rh/beneficios/solicitacoes/tabela-solicitacoes.tsx`

**Interfaces:**
- Consumes: `listarSolicitacoesDoTenant`, `contarPendentes` (Task 3).
- Produces: nova rota `/rh/beneficios/solicitacoes` + tab na página existente; componente `TabelaSolicitacoes` com linhas clicáveis. (Modal de detalhe fica na Task 8.)

- [ ] **Step 1: Adicionar tab na página existente**

Em `app/(app)/rh/beneficios/page.tsx`, adicionar nova tab "Solicitações" às tabs já renderizadas (Quadro/Catálogo/Fechamentos). Padrão de badge: copiar o de `app/(app)/rh/ferias/page.tsx:56-69` (count de pendentes). A tab é visível só se `role in ('administrador', 'rh')`.

- [ ] **Step 2: Criar `/rh/beneficios/solicitacoes/page.tsx`**

Server component. `requireSession` + `assertRh` (ou redirect se outro role). Puxa `listarSolicitacoesDoTenant(tenantId)` + algum filtro por status (default: todas). Renderiza `<TabelaSolicitacoes solicitacoes={...} />`.

- [ ] **Step 3: Criar `tabela-solicitacoes.tsx`**

Cliente. Tabela `table-fixed` + `colgroup` com larguras fixas (seguir `docs/09-identidade-visual-ui.md`). Colunas:
- Colaborador (nome; largura maior)
- Plano (operadora + nome)
- # Dependentes (centralizado)
- Pedido em (DD/MM/AAAA)
- Status (chip colorido)

Chips de status: `pendente` âmbar, `aprovada` verde, `recusada` cinza, `cancelada` cinza claro. Reaproveitar helper de chip de férias se existir; senão, componente inline curto.

Filtro no topo: chips `Todas | Pendentes | Aprovadas | Recusadas | Canceladas`.

Linha clicável (hover `hover:bg-california-red/[0.02]`) abre `<ModalDetalheSolicitacaoBeneficio>` (criado na Task 8). Por enquanto, apenas `console.log` do id — a montagem real do modal entra na próxima task.

- [ ] **Step 4: Verificação visual**

- `/rh/beneficios` com role `rh` → tab "Solicitações" visível com badge de pendentes.
- Clicar tab → vai para `/rh/beneficios/solicitacoes` com a tabela listada.
- Filtro por status funciona.
- `/rh/beneficios` com role `colaborador` → redireciona (comportamento já existente).

- [ ] **Step 5: Typecheck e lint**

```bash
pnpm typecheck && pnpm lint
```

- [ ] **Step 6: Commit**

```bash
git add app/\(app\)/rh/beneficios/page.tsx app/\(app\)/rh/beneficios/solicitacoes/
git commit -m "feat(rh/beneficios): tab e tabela de solicitacoes com badge de pendentes"
```

---

### Task 8: Modal de detalhe + aprovação/recusa

**Files:**
- Create: `app/(app)/rh/beneficios/solicitacoes/modal-detalhe-solicitacao-beneficio.tsx`
- Modify: `app/(app)/rh/beneficios/solicitacoes/tabela-solicitacoes.tsx` — abrir o modal no clique.

**Interfaces:**
- Consumes: `carregarSolicitacaoCompleta` (Task 3); `aprovarSolicitacaoBeneficio`, `recusarSolicitacaoBeneficio` (Task 4).
- Produces: `<ModalDetalheSolicitacaoBeneficio row onFechar onSucesso />` — mesmo padrão do `ModalDetalheSolicitacao` de férias ([modal-detalhe-solicitacao.tsx:39-100](../../../app/(app)/rh/ferias/modal-detalhe-solicitacao.tsx)).

- [ ] **Step 1: Criar o componente**

Dialog shadcn, `max-w-2xl`. Props: `{ row: SolicitacaoBeneficioLista; onFechar: () => void; onSucesso: () => void }`.

Ao montar, `useEffect` chama `carregarSolicitacaoCompleta(row.id, tenantId)` (server action wrapper ou chamada direta — seguir o padrão de `previewValoresFerias`). Enquanto carrega, skeleton curto.

Carregado, exibe:
- Cabeçalho: nome do colaborador, chip de status.
- Bloco "Plano solicitado": operadora + nome + tipo.
- Bloco "Observação do colaborador" (se houver).
- Bloco "Dependentes" (se houver): tabela compacta com nome, parentesco, idade, CPF mascarado (`XXX.XXX.XXX-NN`), e tag "Novo" ou "Existente".

- [ ] **Step 2: Rodapé de ações — pendente**

Se `row.status === 'pendente'`:
- Botão "Recusar" (variante outline) → abre `Textarea` inline "Motivo da recusa" + botões "Cancelar" / "Confirmar recusa". Confirmar dispara `recusarSolicitacaoBeneficio(id, motivo)`.
- Botão "Aprovar" (variante primária) → abre bloco inline com:
  - `Select` para `modo_custeio` (opções: Rateado, Integral empresa, Integral empresa com upgrade), default `Rateado`.
  - `DatePicker` para `data_inicio`, default = 1º dia do mês seguinte à data atual.
  - Opcional `Textarea` "Observação para o histórico".
  - Se `data_inicio` ficar em mês já fechado de benefício (`competencia < mês atual`), mostrar aviso: "Esta data está em uma competência já fechada. A cobrança retroativa será lançada manualmente pelo Financeiro."
  - Botões "Cancelar" / "Confirmar aprovação". Confirmar dispara `aprovarSolicitacaoBeneficio(id, modoCusteio, dataInicio, observacao)`.

Após sucesso de qualquer ação: `onSucesso()` + `onFechar()`.

- [ ] **Step 3: Se não pendente — só visualização**

Mostrar `resolvido_por`, `resolvido_em`, `modo_custeio_aprovado`, `data_inicio_aprovado` (se aprovada) ou `motivo_recusa` (se recusada). Sem botões de ação.

- [ ] **Step 4: Abrir modal na tabela**

Em `tabela-solicitacoes.tsx`, substituir o `console.log` por `setSelecionada(row)` + render condicional do modal. Após `onSucesso`, `router.refresh()`.

- [ ] **Step 5: Verificação visual**

Teste do caminho feliz:
- Em `/rh/beneficios/solicitacoes`, clicar numa solicitação pendente.
- Modal abre com dados corretos.
- "Aprovar" → preencher modo_custeio + data_inicio → confirmar.
- Lista recarrega, status vira "Aprovada".
- Via MCP: confirmar `colaborador_beneficio` criado + `colaborador_beneficio_dependente` + (se tinha novo) `dependentes` novo.

Teste de recusa:
- Clicar outra pendente → "Recusar" → motivo → confirmar.
- Status vira "Recusada".
- Em outra aba, logar como o colaborador e abrir `/perfil` → a solicitação aparece em "Resolvidas recentemente" com o motivo visível.

Teste do aviso de data retroativa:
- Aprovar com `data_inicio` do mês passado → aviso aparece; aprovação ainda funciona.

Teste de aprovação duplicada (race):
- Abrir a mesma pendente em duas abas; aprovar na primeira; na segunda, "Aprovar" → esperar toast de erro "Solicitação não está pendente".

- [ ] **Step 6: Typecheck, lint, build**

```bash
pnpm typecheck && pnpm lint && pnpm build
```

- [ ] **Step 7: Commit**

```bash
git add app/\(app\)/rh/beneficios/solicitacoes/modal-detalhe-solicitacao-beneficio.tsx app/\(app\)/rh/beneficios/solicitacoes/tabela-solicitacoes.tsx
git commit -m "feat(rh/beneficios): modal de detalhe com aprovar e recusar"
```

---

## Verificação final

Após a Task 8:
- `pnpm typecheck && pnpm lint && pnpm build` → tudo limpo.
- Fluxo end-to-end manual:
  1. Colaborador em `/perfil` → solicita plano novo com 1 dependente novo + 1 existente.
  2. RH em `/rh/beneficios` → badge "1" aparece na tab Solicitações.
  3. RH abre a tab, clica na linha, aprova com modo "Rateado" e data 1º do mês seguinte.
  4. Colaborador recarrega `/perfil` → plano aparece em `CardBeneficios` ativo, dependentes listados.
- Auditoria: `select * from audit_events where acao like 'beneficio_solicitacao.%' order by created_at desc limit 10;` mostra criada + aprovada.
