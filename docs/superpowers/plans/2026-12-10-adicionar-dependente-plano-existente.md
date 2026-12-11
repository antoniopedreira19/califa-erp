# Adicionar dependente em plano existente — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Colaborador abre no /perfil pedido de adição de dependente em plano ativo. Cai na mesma fila do RH, aprovação ramifica em TS sem mexer em RPC existente.

**Architecture:** `solicitacao_beneficio` ganha coluna `tipo` + `colaborador_beneficio_id`. Modal reaproveita Passos 2 e 3 do fluxo existente (extraídos em componentes compartilhados). Aprovação TS faz branching: ramo antigo chama RPC `aprovar_solicitacao_beneficio`, ramo novo insere direto em `dependentes` + `colaborador_beneficio_dependente`.

**Tech Stack:** Next.js App Router (Server Actions), TypeScript, Supabase (Postgres + RLS), shadcn/ui, Zod, lucide-react.

**Spec:** [docs/superpowers/specs/2026-12-10-adicionar-dependente-plano-existente-design.md](../specs/2026-12-10-adicionar-dependente-plano-existente-design.md)

## Global Constraints

- Migration aditiva; nunca destrutiva. Aplicada pelo MCP (`mcp__supabase-write__apply_migration`) e commitada junto do código que depende dela.
- `tenant_id` em toda query operacional; nenhuma RPC existente é alterada.
- Strings visíveis ao usuário em pt-BR correto (acentos, cedilha, til).
- Nenhum dado pessoal real em código, teste, fixture ou commit.
- Sem mocks de banco — validação é tsc + lint + simulação SQL direta na sandbox quando possível.
- Commits pequenos, 1 por task. Nunca push sem autorização explícita.

## Review Focus

1. **Vínculo-alvo foi encerrado entre criação e aprovação.** `aprovarSolicitacaoBeneficio` no ramo B deve recarregar o vínculo e falhar com mensagem clara se `data_fim is not null`. Coberto em Task 7, Step `test-ramo-b-vinculo-encerrado`.
2. **Duas solicitações pendentes do mesmo colab no mesmo vínculo.** `solicitarAdicaoDependente` deve rejeitar criação de 2ª pendente. Coberto em Task 4, Step `test-solicitacao-duplicada`.
3. **Dep selecionado como "existente" já está no vínculo.** Server action deve validar antes de criar a solicitação e UI deve filtrar o dep da lista. Coberto em Task 4 (server) + Task 5 (UI filter).
4. **Plano exige_dps mas DPS vem incompleta no payload.** Zod schema + validação explícita (mesmas regras do `solicitarBeneficio`). Coberto em Task 4.
5. **Falha parcial na aprovação (dep criado, link não).** Reaprovar detecta dep já criado por CPF e reusa. Coberto em Task 7, Step `test-ramo-b-idempotencia`.

---

## File Structure

**Criar:**
- `supabase/migrations/20261210020001_solicitacao_beneficio_tipo_e_vinculo.sql` — schema
- `app/(app)/perfil/_passos-solicitacao/passo-dependentes.tsx` — componente compartilhado
- `app/(app)/perfil/_passos-solicitacao/passo-dps.tsx` — componente compartilhado
- `app/(app)/perfil/adicionar-dependente-modal.tsx` — modal novo
- `app/(app)/rh/beneficios/solicitacoes/actions-adicao-dependente.ts` — server action nova

**Modificar:**
- `lib/types.ts` — adicionar enum `SolicitacaoBeneficioTipo` + campos novos em `SolicitacaoBeneficio*`
- `lib/queries/beneficios.ts` — `resumoBeneficiosDoColaborador` retorna 4 campos novos em vínculo; `listarVinculosDoColaborador` idem se for a fonte
- `app/(app)/perfil/card-beneficios.tsx` — interface `VinculoResumo` + botão em `LinhaVinculo` + wiring do modal
- `app/(app)/perfil/solicitar-beneficio-modal.tsx` — remove `Passo2`/`Passo3`/`FormNovoDependente` inline, importa dos compartilhados
- `app/(app)/rh/beneficios/solicitacoes/actions.ts` — `aprovarSolicitacaoBeneficio` ramifica por `tipo`
- `app/(app)/rh/beneficios/solicitacoes/modal-detalhe-solicitacao-beneficio.tsx` — view ramo B
- `app/(app)/rh/beneficios/solicitacoes/tabela-solicitacoes.tsx` — chip de tipo
- `lib/queries/solicitacao-beneficio.ts` — selects passam a trazer `tipo` e `colaborador_beneficio_id`

---

## Task 1: Schema + tipos de domínio

**Files:**
- Create: `supabase/migrations/20261210020001_solicitacao_beneficio_tipo_e_vinculo.sql`
- Modify: `lib/types.ts` (adicionar type + campos)

**Interfaces:**
- Produces:
  - Enum TS `SolicitacaoBeneficioTipo = 'novo_vinculo' | 'adicionar_dependente'`
  - `SolicitacaoBeneficio.tipo: SolicitacaoBeneficioTipo`
  - `SolicitacaoBeneficio.colaborador_beneficio_id: string | null`
  - Mesmos campos em `SolicitacaoBeneficioLista`, `SolicitacaoBeneficioDetalhe` se existirem

- [ ] **Step 1: Escrever a migration**

Comentário no topo explicando por que aditiva, por que `tipo` default='novo_vinculo', por que `NO ACTION` no FK. Corpo:

```sql
alter table solicitacao_beneficio
  add column tipo text not null default 'novo_vinculo'
    check (tipo in ('novo_vinculo', 'adicionar_dependente'));

alter table solicitacao_beneficio
  add column colaborador_beneficio_id uuid
    references colaborador_beneficio(id);

alter table solicitacao_beneficio
  add constraint sb_tipo_coerencia check (
    (tipo = 'novo_vinculo' and colaborador_beneficio_id is null)
    or
    (tipo = 'adicionar_dependente' and colaborador_beneficio_id is not null)
  );

create index idx_sb_colaborador_beneficio_id
  on solicitacao_beneficio(colaborador_beneficio_id)
  where colaborador_beneficio_id is not null;
```

- [ ] **Step 2: Aplicar via MCP**

Usar `mcp__supabase-write__apply_migration` com nome `solicitacao_beneficio_tipo_e_vinculo`. Conferir sucesso com:

```sql
select column_name, data_type, is_nullable
from information_schema.columns
where table_name='solicitacao_beneficio'
  and column_name in ('tipo','colaborador_beneficio_id');
```

Esperado: 2 linhas, `tipo not null`, `colaborador_beneficio_id` nullable.

- [ ] **Step 3: Adicionar tipos em `lib/types.ts`**

Localizar a definição existente de `SolicitacaoBeneficio` (grep). Acima dela adicionar:
```ts
export type SolicitacaoBeneficioTipo = 'novo_vinculo' | 'adicionar_dependente';
```
Em cada interface `SolicitacaoBeneficio*`, adicionar os dois campos novos. `tipo` é non-null, `colaborador_beneficio_id` é `string | null`.

- [ ] **Step 4: Verificar tsc**

Run: `npx tsc --noEmit`
Expected: zero erros (ainda nenhum consumer usa os campos novos).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261210020001_solicitacao_beneficio_tipo_e_vinculo.sql lib/types.ts
git commit -m "feat(beneficios): schema de adicao de dependente em vinculo existente"
```

---

## Task 2: Expandir `VinculoResumo` e `resumoBeneficiosDoColaborador`

**Files:**
- Modify: `lib/queries/beneficios.ts` (função `resumoBeneficiosDoColaborador`, interface se houver)
- Modify: `app/(app)/perfil/card-beneficios.tsx` (interface `VinculoResumo`)

**Interfaces:**
- Consumes: tipos de Task 1
- Produces:
  - `VinculoResumo` ganha: `id: string`, `beneficio_id: string`, `beneficio_operadora: string`, `exige_dps: boolean`
  - `resumoBeneficiosDoColaborador(...).vinculos[i]` retorna esses campos

- [ ] **Step 1: Expandir `VinculoResumo`**

Em `app/(app)/perfil/card-beneficios.tsx`, na interface `VinculoResumo`, adicionar:
```ts
id: string;              // colaborador_beneficio.id
beneficio_id: string;
beneficio_operadora: string;
exige_dps: boolean;
```

- [ ] **Step 2: Expandir `resumoBeneficiosDoColaborador`**

Em `lib/queries/beneficios.ts`, dentro do `.map` que monta `vinculos`, popular os 4 campos novos a partir das linhas já lidas de `colaborador_beneficio` (JOIN em `beneficios`). Se a query atual não traz `operadora` ou `exige_dps`, estender o `.select`.

- [ ] **Step 3: Verificar tsc + lint**

Run: `npx tsc --noEmit && npx next lint --dir app/\(app\)/perfil --dir lib`
Expected: zero erros/warnings.

- [ ] **Step 4: Commit**

```bash
git add lib/queries/beneficios.ts app/\(app\)/perfil/card-beneficios.tsx
git commit -m "refactor(perfil/beneficios): VinculoResumo expoe id, beneficio_id, operadora e exige_dps"
```

---

## Task 3: Extrair `PassoDependentes` e `PassoDps` compartilhados

**Files:**
- Create: `app/(app)/perfil/_passos-solicitacao/passo-dependentes.tsx`
- Create: `app/(app)/perfil/_passos-solicitacao/passo-dps.tsx`
- Modify: `app/(app)/perfil/solicitar-beneficio-modal.tsx` (remove inline, importa)

**Interfaces:**
- Produces:
  - `PassoDependentes` recebe exatamente as props que o `Passo2` original recebia em [solicitar-beneficio-modal.tsx:739](app/(app)/perfil/solicitar-beneficio-modal.tsx#L739). Comportamento idêntico.
  - `PassoDps` recebe as props do `Passo3` original ([solicitar-beneficio-modal.tsx:632](app/(app)/perfil/solicitar-beneficio-modal.tsx#L632)). Comportamento idêntico.
  - `FormNovoDependente` também movido se é interno — se é só usado em `PassoDependentes`, fica no mesmo arquivo.

- [ ] **Step 1: Criar `passo-dependentes.tsx`**

Copiar literal o componente `Passo2` do modal existente, incluindo `FormNovoDependente`, `PARENTESCOS` e helpers (`formatarParentesco`, `calcularIdade`, `gerarKey`). Exportar `PassoDependentes`.

- [ ] **Step 2: Criar `passo-dps.tsx`**

Copiar literal o componente `Passo3` e exportar `PassoDps`.

- [ ] **Step 3: Editar `solicitar-beneficio-modal.tsx`**

Remover `Passo2`, `Passo3`, `FormNovoDependente`, `PARENTESCOS`, `formatarParentesco`, `calcularIdade`, `gerarKey` (se não forem usados fora). Importar `PassoDependentes` e `PassoDps`. Substituir nos locais que usavam.

- [ ] **Step 4: Verificar tsc + lint**

Run: `npx tsc --noEmit && npx next lint --dir app/\(app\)/perfil`
Expected: zero erros.

- [ ] **Step 5: Validação manual — modal antigo intacto**

Abrir /perfil como colab sem plano ativo. Clicar "Solicitar". Verificar que o modal passo 1, passo 2 (incluir deps, cadastrar novo) e passo 3 (DPS) funcionam idênticos ao antes do refactor.

- [ ] **Step 6: Commit**

```bash
git add app/\(app\)/perfil/_passos-solicitacao/passo-dependentes.tsx app/\(app\)/perfil/_passos-solicitacao/passo-dps.tsx app/\(app\)/perfil/solicitar-beneficio-modal.tsx
git commit -m "refactor(perfil/beneficios): extrai PassoDependentes e PassoDps como componentes compartilhados"
```

---

## Task 4: Server action `solicitarAdicaoDependente`

**Files:**
- Create: `app/(app)/rh/beneficios/solicitacoes/actions-adicao-dependente.ts`

**Interfaces:**
- Consumes: tipos de Task 1
- Produces:
  - `solicitarAdicaoDependente(payload): Promise<{ ok: true; id: string } | { ok: false; message: string }>`
  - Payload Zod: `{ colaborador_beneficio_id: uuid, dependentes: Array<{ dependente_id: uuid } | { nome, cpf, data_nascimento, parentesco }>, dps?: Array<DpsPessoaPayload> }`

- [ ] **Step 1: Criar o arquivo com `"use server"` e schema Zod**

Schema igual ao do `solicitarBeneficio` menos o `beneficio_id` (vem via vínculo) e com `colaborador_beneficio_id` obrigatório. `dependentes` tem min(1).

- [ ] **Step 2: Implementar validações no servidor**

Ordem:
1. Resolve `colaborador_id` da sessão (mesmo padrão de `solicitarBeneficio`).
2. Carrega o vínculo-alvo: `select id, tenant_id, colaborador_id, beneficio_id, data_fim from colaborador_beneficio where id = ? AND tenant_id = session.activeTenant.id`. Falha se não achar, se `colaborador_id` não bate, ou se `data_fim is not null`.
3. Carrega o benefício: `select exige_dps, nome from beneficios where id = vinculo.beneficio_id`.
4. Rejeita se já existe solicitação pendente desse colab pra esse vínculo:
   ```sql
   select 1 from solicitacao_beneficio
   where colaborador_id = ? AND colaborador_beneficio_id = ? AND status = 'pendente' limit 1
   ```
   Mensagem: "Já existe uma solicitação pendente para este plano. Cancele a anterior antes de criar outra."
5. Se `exige_dps`: valida payload DPS exatamente como `solicitarBeneficio` (cardinalidade = `dependentes.length`, sem titular, sbd_index válido 0..N-1, coerência de "tudo não" vs respostas S).
6. Pra cada dep **novo** (sem `dependente_id`): checa CPF duplicado no tenant (mesma lógica).
7. Pra cada dep **existente**: confere que `dependente.colaborador_id === colaborador_id` + que não está já em `colaborador_beneficio_dependente` ativo desse vínculo.

- [ ] **Step 3: Persistência (3 INSERTs sequenciais)**

Padrão idêntico ao `solicitarBeneficio`:
- INSERT em `solicitacao_beneficio` com `tipo='adicionar_dependente'`, `colaborador_beneficio_id`, `beneficio_id` (do vínculo), `status='pendente'`, `observacao_colaborador` opcional, `created_by`.
- INSERT em `solicitacao_beneficio_dependente`, captura `sbdIds[]` na ordem de inserção.
- Se `exige_dps` e `dps`: INSERT em `solicitacao_beneficio_dps_pessoa` mapeando `sbd_index → sbdIds[i]`. Sem linha de titular.

- [ ] **Step 4: Auditoria + revalidate**

```ts
await logAuditEvent({
  acao: 'beneficio_solicitacao.criada',
  tenantId, entidadeTipo: 'solicitacao_beneficio', entidadeId: solicitacaoId,
  metadata: {
    tipo: 'adicionar_dependente',
    colaborador_beneficio_id,
    qtde_dependentes: payload.dependentes.length,
    exige_dps,
  },
});
revalidatePath('/perfil');
revalidatePath('/rh/beneficios');
return { ok: true, id: solicitacaoId };
```

- [ ] **Step 5: Verificação — simulação SQL na sandbox**

Rodar `mcp__supabase-write__execute_sql` com um `begin; ... rollback;` autenticado como um colaborador de teste da sandbox que tem vínculo ativo (ex: Antonio TESTE se tiver vínculo lá; senão criar um na sandbox temporariamente). Fazer os 3 INSERTs manualmente com `tipo='adicionar_dependente'` + `colaborador_beneficio_id` + 1 dep novo + 1 DPS. Confirmar que nenhuma constraint quebra.

**Decisão UX de simulação:** usar sandbox (`db9278e5-1293-407f-bd33-d71b7061a849`). Se faltar vínculo lá, perguntar ao Antonio antes de prosseguir.

- [ ] **Step 6: Verificar tsc + lint**

Run: `npx tsc --noEmit && npx next lint --dir app/\(app\)/rh/beneficios`
Expected: zero erros.

- [ ] **Step 7: Commit**

```bash
git add app/\(app\)/rh/beneficios/solicitacoes/actions-adicao-dependente.ts
git commit -m "feat(beneficios): server action solicitarAdicaoDependente"
```

---

## Task 5: Modal `AdicionarDependenteModal`

**Files:**
- Create: `app/(app)/perfil/adicionar-dependente-modal.tsx`

**Interfaces:**
- Consumes:
  - `PassoDependentes` e `PassoDps` de Task 3
  - `solicitarAdicaoDependente` de Task 4
- Produces:
  - `AdicionarDependenteModal` component. Props:
    ```ts
    {
      open: boolean;
      onClose: () => void;
      vinculo: { id: string; beneficio_id: string; beneficio_nome: string; beneficio_operadora: string; beneficio_tipo: BeneficioTipo; exige_dps: boolean };
      dependentesExistentes: DependenteExistente[]; // já filtrados (não no vínculo-alvo)
      colaboradorNome: string;
      colaboradorId: string;
    }
    ```

- [ ] **Step 1: Esqueleto do modal com Dialog + wizard**

Copiar estrutura do `SolicitarBeneficioModal` (header, step indicator, rodapé fixo). Passos: 1=Dependentes, 2=Saúde (se `exige_dps`). Total: 2 passos ou 1.

- [ ] **Step 2: Lógica de estado**

Reusar `useRascunhoDps({ beneficioId: vinculo.beneficio_id, colaboradorId })`. Estado:
- `incluirDependentes` **sempre true** (não é opcional nesse fluxo; não tem radio "só titular"). A infra do `PassoDependentes` aceita — passar `incluirDependentes={true}` e esconder/não renderizar o radio.
- `dependentesExistentesSelecionados`, `dependentesNovos`, `dpsState` — mesma estrutura do modal antigo.

**Decisão UX:** `PassoDependentes` recebe uma prop nova opcional `esconderRadioSoTitular?: boolean` (default false). Modal antigo passa `false`, novo passa `true`. É mudança backwards-compat em [passo-dependentes.tsx].

- [ ] **Step 3: Submit chama `solicitarAdicaoDependente`**

Monta `dependentesPayload` (mesmo padrão) + `dpsPayload` (ordenado por `sbd_index`, SEM titular). Trata ok/erro.

- [ ] **Step 4: Pequena edição em `passo-dependentes.tsx` — nova prop**

Adicionar `esconderRadioSoTitular?: boolean`. Quando true, esconder o bloco `<div><p>Quem entrará no plano?</p>...</div>` e sempre renderizar a seção de deps.

- [ ] **Step 5: Verificar tsc + lint**

Run: `npx tsc --noEmit && npx next lint --dir app/\(app\)/perfil`
Expected: zero.

- [ ] **Step 6: Commit**

```bash
git add app/\(app\)/perfil/adicionar-dependente-modal.tsx app/\(app\)/perfil/_passos-solicitacao/passo-dependentes.tsx
git commit -m "feat(perfil/beneficios): modal de adicionar dependente em plano existente"
```

---

## Task 6: Botão "+ Dep" em `LinhaVinculo` + wiring

**Files:**
- Modify: `app/(app)/perfil/card-beneficios.tsx` (`LinhaVinculo` + estado do card)
- Modify: `app/(app)/perfil/page.tsx` (passar dependentes filtrados por vínculo? ou card decide — ver step 2)

**Interfaces:**
- Consumes: Task 2 (`VinculoResumo` expandida), Task 5 (`AdicionarDependenteModal`)

- [ ] **Step 1: Estado `vinculoParaAdicionarDep` no `CardBeneficios`**

`const [vinculoParaAdicionarDep, setVinculoParaAdicionarDep] = useState<VinculoResumo | null>(null)`

Passar `onAdicionarDep: () => setVinculoParaAdicionarDep(vinculo)` pra cada `LinhaVinculo`.

- [ ] **Step 2: Decidir origem dos `dependentesExistentes` filtrados**

O card recebe `dependentesExistentes: DependenteExistente[]` da `page.tsx`, mas pro modal precisa filtrar "deps que NÃO estão no vínculo-alvo". `DependenteExistente` atual (vem de `page.tsx`) só traz `id, nome, parentesco, data_nascimento, ativo, data_fim`.

**Decisão:** Expandir `DependenteExistente` com `planos_incluidos_ids: string[]` (vinculo_ids). `listarDependentesDoColaborador` já retorna `planos_incluidos[].vinculo_id` — o `page.tsx` só precisa mapear pra passar o array de ids. Modal filtra:
```ts
dependentesExistentes.filter(d => !d.planos_incluidos_ids.includes(vinculo.id))
```

Modificar `DependenteExistente` em `solicitar-beneficio-modal.tsx` (adicionar `planos_incluidos_ids`) e `page.tsx` (preencher no `.map`). O modal antigo ignora o campo novo.

- [ ] **Step 3: Botão no `LinhaVinculo`**

Adicionar `onAdicionarDep` à prop. Renderizar botão ao lado direito da linha. Estilo:
```tsx
<button
  type="button"
  onClick={onAdicionarDep}
  className="shrink-0 inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-california-red/40 hover:text-california-red"
  aria-label={`Adicionar dependente em ${vinculo.beneficio_nome}`}
>
  <UserPlus className="h-3.5 w-3.5" />
  Dep
</button>
```
Importar `UserPlus` de `lucide-react`.

- [ ] **Step 4: Renderizar `AdicionarDependenteModal`**

Depois do `SolicitarBeneficioModal`:
```tsx
{vinculoParaAdicionarDep && (
  <AdicionarDependenteModal
    open
    onClose={() => setVinculoParaAdicionarDep(null)}
    vinculo={vinculoParaAdicionarDep}
    dependentesExistentes={dependentesExistentes.filter(d => !d.planos_incluidos_ids?.includes(vinculoParaAdicionarDep.id))}
    colaboradorNome={colaboradorNome}
    colaboradorId={colaboradorId}
  />
)}
```

- [ ] **Step 5: Verificar tsc + lint**

Run: `npx tsc --noEmit && npx next lint --dir app/\(app\)/perfil`
Expected: zero.

- [ ] **Step 6: Validação manual — fluxo do colab**

- Login como colab com vínculo ativo (ex: alguém com SulAmerica em prod se Antonio autorizar; senão sandbox).
- Abrir /perfil, ver botão "+ Dep" na linha do plano.
- Clicar → modal abre.
- Selecionar dep existente (se houver) ou cadastrar novo.
- Se SulAmerica: preencher DPS (1 dep → 1 linha de DPS).
- Enviar. Verificar que cria `solicitacao_beneficio` com `tipo='adicionar_dependente'` + linhas filhas.
- Se Bradesco: só passo 1, enviar direto.
- Checar que /rh/beneficios/solicitacoes lista a solicitação (mesmo que ainda sem diferenciação visual — Task 8).

- [ ] **Step 7: Commit**

```bash
git add app/\(app\)/perfil/card-beneficios.tsx app/\(app\)/perfil/solicitar-beneficio-modal.tsx app/\(app\)/perfil/page.tsx
git commit -m "feat(perfil/beneficios): botao + Dep na linha do plano abre modal"
```

---

## Task 7: Ramo B em `aprovarSolicitacaoBeneficio`

**Files:**
- Modify: `app/(app)/rh/beneficios/solicitacoes/actions.ts` (função `aprovarSolicitacaoBeneficio`)

**Interfaces:**
- Consumes: tipos de Task 1

- [ ] **Step 1: Ler `tipo` + `colaborador_beneficio_id` da solicitação no início**

```ts
const { data: sol } = await supabase
  .from('solicitacao_beneficio')
  .select('id, tipo, colaborador_beneficio_id, beneficio_id, colaborador_id, tenant_id, status')
  .eq('id', id).maybeSingle();
if (!sol || sol.status !== 'pendente') return { ok: false, message: '...' };
```

- [ ] **Step 2: Ramo A (`novo_vinculo`) — comportamento atual**

Deixar exatamente como está hoje (chamada RPC + audit).

- [ ] **Step 3: Ramo B (`adicionar_dependente`) — validações**

1. Recarregar vínculo-alvo: `data_fim IS NULL`? Senão falha com "Vínculo foi encerrado após a criação da solicitação. Recuse e peça nova solicitação."
2. Carregar `solicitacao_beneficio_dependente` com `select *`.

- [ ] **Step 4: Ramo B — INSERT em `dependentes` com idempotência**

Pra cada linha SBD com `dependente_id=null` (dep novo): antes de inserir, buscar por CPF no tenant:
```ts
const { data: existente } = await supabase.from('dependentes')
  .select('id').eq('tenant_id', sol.tenant_id).eq('colaborador_id', sol.colaborador_id).eq('cpf', sbd.cpf).maybeSingle();
if (existente) usar existente.id;
else INSERT em dependentes RETURNING id;
```
Guardar mapping `sbd.id → dep_id` pra passo seguinte.

Pra linhas SBD com `dependente_id` já setado (dep existente): mapping direto.

- [ ] **Step 5: Ramo B — INSERT em `colaborador_beneficio_dependente`**

Pra cada `dep_id`:
```ts
await supabase.from('colaborador_beneficio_dependente').insert({
  tenant_id: sol.tenant_id,
  colaborador_beneficio_id: sol.colaborador_beneficio_id,
  dependente_id: dep_id,
  data_inicio: new Date().toISOString().slice(0,10),
  // data_fim null
});
```
Se falhar com UNIQUE violation em `uniq_cbd_ativo`: tratar como "já aprovado antes, ok" (idempotência).

- [ ] **Step 6: Ramo B — UPDATE + audit**

```ts
await supabase.from('solicitacao_beneficio').update({
  status: 'aprovada',
  resolvido_em: new Date().toISOString(),
  resolvido_por: session.profile.id,
  observacao_rh: observacaoRh ?? null,
}).eq('id', id);

await logAuditEvent({
  acao: 'beneficio_solicitacao.aprovada',
  tenantId: sol.tenant_id,
  entidadeTipo: 'solicitacao_beneficio', entidadeId: id,
  metadata: {
    tipo: 'adicionar_dependente',
    vinculo_id: sol.colaborador_beneficio_id,
    qtde_deps: deps_inseridos,
  },
});
revalidatePath('/perfil');
revalidatePath('/rh/beneficios');
return { ok: true, id };
```

- [ ] **Step 7: Verificação — simulação SQL na sandbox dos 3 cenários**

Rodar como admin/RH simulado no MCP (sandbox):
- **test-ramo-b-vinculo-encerrado:** solicitacao com `colaborador_beneficio_id` cujo vínculo tem `data_fim` setado. Rodar fluxo da action manualmente (SELECT → detectar → não insere, retorna erro).
- **test-ramo-b-idempotencia:** criar dep via INSERT direto, depois rodar o fluxo da action novamente; deve detectar existente por CPF e reusar.
- **test-ramo-b-dupla-aprovacao:** 2 solicitações pendentes pro mesmo vínculo+dep. Primeira aprovar, segunda bate no UNIQUE.

Validar com SELECTs em `colaborador_beneficio_dependente` + rollback no fim.

- [ ] **Step 8: Verificar tsc + lint**

Run: `npx tsc --noEmit && npx next lint --dir app/\(app\)/rh`
Expected: zero.

- [ ] **Step 9: Commit**

```bash
git add app/\(app\)/rh/beneficios/solicitacoes/actions.ts
git commit -m "feat(rh/beneficios): aprovarSolicitacaoBeneficio ramifica por tipo"
```

---

## Task 8: UI do RH — chip de tipo + modal de detalhe ramo B

**Files:**
- Modify: `lib/queries/solicitacao-beneficio.ts` (selects passam a trazer `tipo`, `colaborador_beneficio_id`)
- Modify: `app/(app)/rh/beneficios/solicitacoes/tabela-solicitacoes.tsx` (chip de tipo)
- Modify: `app/(app)/rh/beneficios/solicitacoes/modal-detalhe-solicitacao-beneficio.tsx` (view ramo B)

**Interfaces:**
- Consumes: Task 1 (tipos), Task 7 (action já ramificada)

- [ ] **Step 1: Estender selects em `lib/queries/solicitacao-beneficio.ts`**

Adicionar `tipo, colaborador_beneficio_id` ao `.select()` das queries que alimentam a listagem e o detalhe. Para o detalhe, também trazer info do vínculo-alvo quando `tipo='adicionar_dependente'`:
```ts
colaborador_beneficio:colaborador_beneficio_id(id, data_inicio, modo_custeio, beneficio:beneficios(nome, operadora))
```

- [ ] **Step 2: Chip de tipo na listagem**

Em `tabela-solicitacoes.tsx`, adicionar coluna/badge. Rendering:
```tsx
{sol.tipo === 'adicionar_dependente' ? (
  <span className="inline-flex items-center rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-violet-800">
    Incluir dependente
  </span>
) : (
  <span className="inline-flex items-center rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-800">
    Plano novo
  </span>
)}
```

- [ ] **Step 3: Modal de detalhe — view ramo B**

Detectar `solicitacao.tipo`. Se `'adicionar_dependente'`:
- Topo: "Adicionar dependente em: **[Plano X — Operadora Y]** · vigente desde dd/mm/aaaa · modo Z"
- Esconder/omitir seção de "modo_custeio" e "data_inicio" do form de aprovação.
- Botão de aprovar envia `modoCusteio` e `dataInicio` como `null`/undefined (action já ignora no ramo B).
- Mensagem acima do botão: "Ao aprovar, N dependente(s) serão incluídos no plano a partir de hoje."

- [ ] **Step 4: Verificar tsc + lint**

Run: `npx tsc --noEmit && npx next lint --dir app/\(app\)/rh/beneficios`
Expected: zero.

- [ ] **Step 5: Validação manual — fluxo RH end-to-end**

- Criar solicitação de adição (via Task 6, fluxo colab).
- Login como RH, abrir /rh/beneficios/solicitacoes.
- Ver chip "Incluir dependente" na linha.
- Abrir detalhe: ver "Adicionar dependente em: [Plano] · vigente desde ..." + lista de deps.
- Aprovar.
- Verificar: dep foi criado em `dependentes` (se novo) e linha em `colaborador_beneficio_dependente` ligada ao vínculo-alvo. Solicitação com `status='aprovada'`.
- Login de volta como colab, abrir /perfil: ver que o dep aparece contabilizado no vínculo (`qtde_dependentes_no_plano` incrementou).

- [ ] **Step 6: Commit**

```bash
git add lib/queries/solicitacao-beneficio.ts app/\(app\)/rh/beneficios/solicitacoes/tabela-solicitacoes.tsx app/\(app\)/rh/beneficios/solicitacoes/modal-detalhe-solicitacao-beneficio.tsx
git commit -m "feat(rh/beneficios): UI diferencia solicitacao de adicao de dependente"
```

---

## Task 9: Checklist E2E dos 4 cenários

**Files:** nenhum — validação manual pura.

- [ ] **Step 1: Cenário A — SulAmerica + dep novo + DPS**

- Colab com SulAmerica ativo entra em /perfil, clica "+ Dep" no plano.
- Passo 1: cadastra dep novo (Nome, CPF válido, data nasc, parentesco "Filho(a)").
- Passo 2 (DPS): preenche altura/peso, responde tudo NÃO, marca veracidade, envia.
- RH aprova. Dep entra em `dependentes` + `colaborador_beneficio_dependente`.

- [ ] **Step 2: Cenário B — SulAmerica + dep existente + DPS**

- Colab já tem dep cadastrado em outro plano (ex: Bradesco Dental). Clica "+ Dep" no SulAmerica.
- Passo 1: seleciona dep existente.
- Passo 2 (DPS): preenche altura/peso dele + respostas.
- RH aprova. Linha nova em `colaborador_beneficio_dependente` ligando esse dep ao vínculo SulAmerica.

- [ ] **Step 3: Cenário C — Bradesco Dental + dep novo (sem DPS)**

- Colab com Bradesco clica "+ Dep".
- Passo 1: cadastra dep novo.
- **Sem passo 2** (plano não exige_dps). Envia direto.
- RH aprova.

- [ ] **Step 4: Cenário D — Bradesco Dental + dep existente (sem DPS)**

- Colab seleciona dep existente.
- Envia direto. RH aprova.

- [ ] **Step 5: Marcar como completo + nota no handoff**

Se tudo passar, feature está pronta. Nada a commitar.

---

## Observações finais pro executor

- **Sandbox vs prod:** quando o plano pedir "simular com SQL", **use a sandbox** (`db9278e5-1293-407f-bd33-d71b7061a849`). Se faltar fixture (ex: colab com vínculo ativo), pergunte ao Antonio antes de mudar o alvo.
- **Nunca pushar** sem autorização explícita — commits ficam locais.
- Se descobrir no caminho que a spec silencia algo que muda o que vai ser construído (não é só "builder call"), pause e consulte.
