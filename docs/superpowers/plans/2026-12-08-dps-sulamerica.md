# DPS SulAmérica — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trazer a Declaração Pessoal de Saúde (DPS) da SulAmérica pra dentro do wizard de solicitação de benefício que já foi mergeado, bloqueando envio quando o plano exige e sem DPS completa.

**Architecture:** Flag `exige_dps` no catálogo de benefícios dispara passo 3 condicional no wizard. Respostas vão pra nova tabela `solicitacao_beneficio_dps_pessoa` com RLS mais rigorosa (dado de saúde = LGPD Art. 11). Rascunho local via `localStorage` com chave por `beneficio_id + colaborador_id`. Modal detalhe do RH ganha seção de visualização + botão pra baixar PDF do DPS pra enviar à operadora.

**Tech Stack:** Next.js App Router (server components + server actions), Supabase Postgres (nova tabela com generated column IMC + RLS + audit), shadcn/ui (Dialog existente + Accordion novo + RadioGroup), React Hook Form + Zod, lib de PDF (reusar a que o projeto já usa pra recibo de férias — descobrir em T7).

**Spec:** [docs/superpowers/specs/2026-12-08-dps-sulamerica-design.md](../specs/2026-12-08-dps-sulamerica-design.md)

**Extende:** feature mergeada em `main` (commits 618b3f87..b4ed3730) — 2 tabelas, RPC, 4 server actions, 6 componentes. Zero refatoração nesses arquivos existentes exceto estender o payload da action `solicitarBeneficio`, estender o modal detalhe do RH, estender a query `carregarSolicitacaoCompleta`.

## Global Constraints

- **Dado de saúde é PII categoria especial (LGPD Art. 11).** RLS mais rigorosa: `is_tenant_admin OR is_tenant_rh OR is_colaborador_proprio` — **nunca financeiro**. Audit de LEITURA (não só CUD), sem conteúdo das respostas em metadata.
- **Fluxo de banco MCP.** Migration aplicada via `mcp__supabase-write__apply_migration`, conferida via `execute_sql`, commitada junto do código que depende.
- **PII fake.** Nenhum CPF/nome/email real em comentário, fixture, teste, migration, nada. Hook `scripts/check-pii.sh` ativo.
- **Tipos à mão em `lib/types.ts`.** Toda mudança de coluna/enum visível no front atualiza o tipo no mesmo commit.
- **Ortografia pt-BR correta em toda string visível** — Declaração, Saúde, Dependentes, Veracidade, Próxima, Voltar, Enviar, etc.
- **Padrão de action já existente:** `"use server"` + `requireSession` + `createClient` + `logAuditEvent` + `revalidatePath`. Retorno `{ok} | {ok:false, message}`. Ver `app/(app)/rh/beneficios/solicitacoes/actions.ts` como referência.
- **Branch `main`.** Sem feature branch, sem worktree, sem push entre tarefas.
- **Scripts:** `npm run typecheck`, `npm run lint`, `npm run build` (não `pnpm`).
- **Projeto sem test runner** pra código TS/React — verificação é `typecheck + lint + build + MCP + manual browser trace`.

## Review Focus

1. **Colaborador envia solicitação com DPS incompleta ou vazia quando o plano exige.** T4 action rejeita com `{ok:false, message:"DPS incompleta..."}`. T5 botão Enviar fica desabilitado até todas as pessoas terem DPS válida. Cobre: toggle sem resposta, altura sem peso, SIM sem descrição, checkbox de veracidade desmarcado.
2. **Rascunho antigo contamina solicitação nova** quando o colaborador troca o `beneficioId` no passo 1. T5 usa chave `dps-rascunho-${beneficioId}-${colaboradorId}` — trocar o plano muda a chave, não carrega rascunho do outro plano.
3. **RH ou admin acessa detalhes e vaza em logs.** T4 `logDpsRead` grava `beneficio_solicitacao_dps.lida` com `{solicitacao_id, acessou_detalhe:true}` — nunca `{respostas: ...}` ou qualquer campo com conteúdo. T6 render também não loga.
4. **Financeiro consegue ler DPS por brecha de RLS.** T1 policy SELECT explicitamente NÃO inclui `is_tenant_financeiro`. T6 lista 5 cenários de verificação RLS; executor roda via MCP `execute_sql` com simulação de role.
5. **PDF baixado pelo RH contém dado velho** (colaborador editou depois de recusa). T7 action gera PDF do estado atual do banco a cada click no botão — nunca cacheia.

---

### Task 1: Migration — `exige_dps` + `solicitacao_beneficio_dps_pessoa` + RLS

**Files:**
- Create: `supabase/migrations/20261208020001_dps_sulamerica.sql`

**Interfaces:**
- Produces:
  - Coluna `beneficios.exige_dps boolean not null default false` com backfill pros planos SulAmérica.
  - Tabela `public.solicitacao_beneficio_dps_pessoa` com colunas, FKs, CHECK constraints, generated column `imc`, índices únicos (titular por solicitação, dep por sbd_id).
  - RLS policies conforme spec §RLS.
  - GRANTS `select, insert, update` a `authenticated` (NÃO delete); revoke `anon`.
  - Trigger `trg_dps_updated_at` reusando `fn_set_updated_at()` existente.

- [ ] **Step 1: Escrever a migration**

Topo: comentário com o racional (3-4 linhas citando o design §Schema e o par `exige_dps` + `solicitacao_beneficio_dps_pessoa`).

Conteúdo em ordem:
1. `alter table public.beneficios add column exige_dps boolean not null default false;`
2. Backfill: `update public.beneficios set exige_dps = true where operadora ilike 'SulAmerica%';` (ajustar se o nome exato no catálogo for diferente — verificar antes).
3. `create table public.solicitacao_beneficio_dps_pessoa (...)` com todas as colunas do design doc, FKs (`solicitacao_id → solicitacao_beneficio(id) on delete cascade`, `sbd_id → solicitacao_beneficio_dependente(id) on delete cascade`), CHECK `dps_pessoa_coerencia` (titular → sbd_id null; dependente → sbd_id not null), CHECKs de range em altura (30-250) e peso (1-400), coluna `imc` como `generated always as (... ) stored`.
4. Índices únicos parciais: `uq_dps_pessoa_titular (solicitacao_id) where pessoa_tipo = 'titular'`, `uq_dps_pessoa_dep (sbd_id) where sbd_id is not null`.
5. Índice regular `idx_dps_solicitacao (solicitacao_id)`.
6. Trigger `trg_dps_updated_at` chamando `public.fn_set_updated_at()`.
7. `alter table ... enable row level security;`
8. 4 policies: SELECT (admin/rh/próprio via `exists (select 1 from solicitacao_beneficio sb where sb.id = solicitacao_id and (is_tenant_admin(sb.tenant_id) or is_tenant_rh(sb.tenant_id) or is_colaborador_proprio(sb.colaborador_id)))`); INSERT (próprio + `solicitacao.status='pendente'`); UPDATE (próprio + pendente, ou admin/rh via exists); nenhum DELETE (CASCADE cuida).
9. `grant select, insert, update on public.solicitacao_beneficio_dps_pessoa to authenticated;`
10. `revoke all on public.solicitacao_beneficio_dps_pessoa from anon;`

- [ ] **Step 2: Aplicar via MCP**

Use `mcp__supabase-write__apply_migration`.

- [ ] **Step 3: Conferir via MCP que aplicou**

Via `execute_sql`:
- `select column_name from information_schema.columns where table_name = 'beneficios' and column_name = 'exige_dps';` → 1 linha.
- `select count(*) from public.beneficios where exige_dps = true;` → ≥ 1 (SulAmérica catalogada).
- `select policyname, cmd from pg_policies where tablename = 'solicitacao_beneficio_dps_pessoa';` → esperar SELECT, INSERT, UPDATE (admin/rh) e UPDATE (próprio) = 4 linhas (pode variar entre 3 e 4 conforme consolide ou separe os UPDATE).
- `select has_table_privilege('authenticated', 'public.solicitacao_beneficio_dps_pessoa', 'delete');` → `false`.
- `select has_table_privilege('anon', 'public.solicitacao_beneficio_dps_pessoa', 'select');` → `false`.
- `select conname from pg_constraint where conrelid = 'public.solicitacao_beneficio_dps_pessoa'::regclass and contype = 'c';` → esperar `dps_pessoa_coerencia`, CHECKs de altura e peso.
- IMC generated: insert ad-hoc com `altura_cm=170, peso_kg=68`, confirmar `imc = 23.53`, deletar.

- [ ] **Step 4: Verificar que `financeiro` NÃO está nas policies de SELECT**

Via `execute_sql`:
```sql
select policyname, qual
from pg_policies
where tablename = 'solicitacao_beneficio_dps_pessoa' and cmd = 'SELECT';
```
Validar que a expressão `qual` não contém `is_tenant_financeiro`.

- [ ] **Step 5: Commitar migration**

```bash
git add supabase/migrations/20261208020001_dps_sulamerica.sql
git commit -m "feat(beneficios): exige_dps + tabela solicitacao_beneficio_dps_pessoa"
```

---

### Task 2: Constantes DPS + tipos TS + Zod schema

**Files:**
- Create: `lib/beneficios/dps-perguntas.ts`
- Modify: `lib/types.ts`

**Interfaces:**
- Consumes: tabela criada em T1.
- Produces:
  - `DPS_PERGUNTAS: readonly string[25]` — exportado em `lib/beneficios/dps-perguntas.ts`. Textos exatos em pt-BR vindos do PDF da SulAmérica (print da conversa).
  - Tipos em `lib/types.ts`:
    - `DpsResposta = 'S' | 'N'`
    - `DpsRespostas = Record<\`q${number}\`, DpsResposta>`
    - `DpsDetalhes = Record<\`q${number}\`, string>`
    - `DpsPessoaPayload` — shape do que o cliente envia pro server:
      ```ts
      type DpsPessoaPayload = {
        pessoa_tipo: 'titular' | 'dependente';
        sbd_index: number | null;  // index no array dependentes do payload da solicitação; null pro titular
        altura_cm: number;
        peso_kg: number;
        respondeu_tudo_nao: boolean;
        respostas: DpsRespostas;
        detalhes: DpsDetalhes;
        veracidade_aceita: boolean;
      };
      ```
    - `DpsPessoa` — shape do que o server devolve pra UI de detalhe:
      ```ts
      type DpsPessoa = {
        pessoa_tipo: 'titular' | 'dependente';
        pessoa_nome: string;
        altura_cm: number;
        peso_kg: number;
        imc: number;
        respondeu_tudo_nao: boolean;
        respostas: DpsRespostas;
        detalhes: DpsDetalhes;
        veracidade_aceita: boolean;
        declarada_em: string;
      };
      ```
    - `BeneficioComExigeDps extends Beneficio` apenas adiciona `exige_dps: boolean`.

- [ ] **Step 1: Criar `lib/beneficios/dps-perguntas.ts`**

Export `DPS_PERGUNTAS` com 25 strings. Textos verbatim das 25 perguntas do Quadro I do PDF da SulAmérica (print da conversa). Topo do arquivo: comentário de 2 linhas com a fonte (PDF Quadro I e Continuação). Index 0 corresponde à pergunta `q1`.

- [ ] **Step 2: Adicionar tipos em `lib/types.ts`**

Adicionar os 5 tipos listados acima. Manter alfabeticamente perto dos tipos existentes de `SolicitacaoBeneficio*`. Nenhum tipo é removido.

- [ ] **Step 3: Verificar com typecheck**

```bash
npm run typecheck
```

Esperado: 0 erros.

- [ ] **Step 4: Commit**

```bash
git add lib/beneficios/dps-perguntas.ts lib/types.ts
git commit -m "feat(beneficios): constantes DPS e tipos TS"
```

---

### Task 3: Estender `listarBeneficiosDisponiveisParaSolicitacao` e `carregarSolicitacaoCompleta`

**Files:**
- Modify: `lib/queries/beneficios.ts` — `listarBeneficiosDisponiveisParaSolicitacao` passa a devolver `exige_dps` no shape.
- Modify: `lib/queries/solicitacao-beneficio.ts` — `carregarSolicitacaoCompleta` passa a popular `dps: DpsPessoa[] | null` quando o benefício exige DPS.

**Interfaces:**
- Consumes: tipos de T2, tabela de T1.
- Produces:
  - `listarBeneficiosDisponiveisParaSolicitacao` retorna `Array<{ id, nome, operadora, tipo, exige_dps }>` — campo novo adicionado, resto preservado.
  - `SolicitacaoBeneficioCompleta` ganha `dps: DpsPessoa[] | null` (em `lib/types.ts` via T2 do shape — ajuste aqui se precisou).
  - `carregarSolicitacaoCompleta` faz `Promise.all` com o fetch das linhas de `solicitacao_beneficio_dps_pessoa` quando `beneficio.exige_dps=true`; resolve `pessoa_nome` via join (titular = `colaboradores.nome`; dependente via `solicitacao_beneficio_dependente.nome` ou `dependentes.nome` conforme o caminho do dependente na solicitação).

- [ ] **Step 1: Estender `listarBeneficiosDisponiveisParaSolicitacao`**

Em `lib/queries/beneficios.ts`: ajustar `.select("id, nome, operadora, tipo")` → `.select("id, nome, operadora, tipo, exige_dps")`. Atualizar o tipo retornado inline (ou importar de `lib/types.ts`) pra incluir o novo campo. Nenhuma outra mudança.

- [ ] **Step 2: Estender `SolicitacaoBeneficioCompleta` em `lib/types.ts`**

Adicionar `dps: DpsPessoa[] | null` na interface. Quando o benefício não exige, é `null`. Quando exige, é array (pode estar vazio em casos degenerados, mas espera-se 1 + N_deps elementos).

- [ ] **Step 3: Estender `carregarSolicitacaoCompleta`**

Em `lib/queries/solicitacao-beneficio.ts`:
- Dentro do `Promise.all` existente que puxa header + dependentes, adicionar a query do DPS condicional: ler primeiro `beneficios.exige_dps` do benefício da solicitação (já vem no header via embed). Se false → `dps: null`. Se true → `select pessoa_tipo, sbd_id, altura_cm, peso_kg, imc, respondeu_tudo_nao, respostas, detalhes, veracidade_aceita, declarada_em, created_at from solicitacao_beneficio_dps_pessoa where solicitacao_id = $1`.
- Normalizar `pessoa_nome`: para titular, usar `colaborador.nome` já carregado no header. Para dependente, resolver via `sbd_id → solicitacao_beneficio_dependente → nome payload OR dependente.nome embed`.

- [ ] **Step 4: Verificar com typecheck**

```bash
npm run typecheck
```

Esperado: 0 erros. (Se o retorno do novo campo não bater, estoura aqui.)

- [ ] **Step 5: Commit**

```bash
git add lib/queries/beneficios.ts lib/queries/solicitacao-beneficio.ts lib/types.ts
git commit -m "feat(beneficios): queries incluem exige_dps e dps completa"
```

---

### Task 4: Server action `solicitarBeneficio` valida DPS + helper `logDpsRead`

**Files:**
- Modify: `app/(app)/rh/beneficios/solicitacoes/actions.ts`
- Modify: `lib/auth/audit.ts` — adicionar nova ação `beneficio_solicitacao_dps.lida`.

**Interfaces:**
- Consumes: tipos de T2 (`DpsPessoaPayload`, `DpsRespostas`, `DpsDetalhes`); shape de query de T3 (`SolicitacaoBeneficioCompleta.dps`).
- Produces:
  - Payload do `solicitarBeneficio` ganha campo opcional:
    ```ts
    dps?: DpsPessoaPayload[];
    ```
    Quando o benefício escolhido tem `exige_dps=true`, o payload DEVE conter 1 titular + N dependentes exatos (cardinalidade = 1 + payload.dependentes.length). Se não bater, action retorna `{ok:false, message:"DPS incompleta. Preencha dados de saúde de todas as pessoas antes de enviar."}`.
  - Helper `logDpsRead(solicitacaoId: string): Promise<void>` em `app/(app)/rh/beneficios/solicitacoes/actions.ts` (ou arquivo separado) — chamado pelo wrapper `carregarDetalhe` quando o benefício exige DPS.
  - Novo evento de audit: `"beneficio_solicitacao_dps.lida"` com metadata `{ solicitacao_id, acessou_detalhe: true }` — **sem** conteúdo das respostas.

- [ ] **Step 1: Adicionar ação em `lib/auth/audit.ts`**

Adicionar `"beneficio_solicitacao_dps.lida"` ao union `AuditAction`, logo após as 4 ações `beneficio_solicitacao.*` existentes. Nenhuma outra mudança.

- [ ] **Step 2: Estender Zod schema de `solicitarBeneficio`**

Em `app/(app)/rh/beneficios/solicitacoes/actions.ts`, adicionar schema `dpsPessoaSchema`:
```ts
const dpsRespostasSchema = z.record(z.enum(['S', 'N']));  // sem .strict pra aceitar q1..q25
const dpsDetalhesSchema = z.record(z.string().min(1).max(500));

const dpsPessoaSchema = z.object({
  pessoa_tipo: z.enum(['titular', 'dependente']),
  sbd_index: z.number().int().nullable(),
  altura_cm: z.number().int().min(30).max(250),
  peso_kg: z.number().min(1).max(400),
  respondeu_tudo_nao: z.boolean(),
  respostas: dpsRespostasSchema,
  detalhes: dpsDetalhesSchema,
  veracidade_aceita: z.literal(true),  // deve estar explicitamente marcado
}).strict();
```

No schema principal `solicitarBeneficioSchema`, adicionar `dps: z.array(dpsPessoaSchema).optional()`.

Dentro da action `solicitarBeneficio`, após validar payload com Zod e resolver colaborador_id, ANTES do INSERT em `solicitacao_beneficio`:
- Query `select exige_dps from beneficios where id = $1 and tenant_id = $2`.
- Se `exige_dps=true`:
  - Validar `dps.length === 1 + dependentes.length`. Senão: retornar `{ok:false, message:"DPS incompleta. Preencha dados de saúde de todas as pessoas antes de enviar."}`.
  - Validar que há exatamente 1 titular (`pessoa_tipo==='titular'`) e N dependentes com `sbd_index` apontando pros índices 0..(N-1) dos dependentes. Qualquer inconsistência → `{ok:false, message:"DPS incompleta ou inconsistente."}`.
  - Validar que cada SIM em `respostas` tem `detalhes` correspondente não-vazio. Senão: `{ok:false, message:"Preencha o detalhe das perguntas respondidas SIM."}`.
  - Validar coerência `respondeu_tudo_nao` com `respostas`: se `respondeu_tudo_nao=true`, nenhuma pergunta pode ser `'S'`. Se `false`, pelo menos uma deve ser `'S'`.

- [ ] **Step 3: Inserir linhas de DPS após criar a solicitação**

Após o INSERT da `solicitacao_beneficio` e dos `solicitacao_beneficio_dependente` (capturando os ids destes últimos em ordem), se há DPS:
- Montar array de insert pra `solicitacao_beneficio_dps_pessoa`:
  - Titular: `{solicitacao_id, pessoa_tipo:'titular', sbd_id:null, altura_cm, peso_kg, respondeu_tudo_nao, respostas, detalhes, veracidade_aceita:true, declarada_em: new Date().toISOString()}`.
  - Dependentes: cada um com `sbd_id` = id do `solicitacao_beneficio_dependente` correspondente ao `sbd_index`.
- Insert bulk.
- Em caso de erro: tratar como já tratamos erro de dependentes — retornar `{ok:false, message}` (deixa a solicitação órfã, consistente com Minor parkado da feature principal).

- [ ] **Step 4: Estender metadata do `logAuditEvent("beneficio_solicitacao.criada", ...)`**

Adicionar `exige_dps: boolean` e `dps_completa: boolean` ao metadata. **Nunca** incluir `respostas`, `detalhes`, `altura_cm`, `peso_kg`, ou `imc`.

- [ ] **Step 5: Criar helper `logDpsRead`**

Nova função exportada em `actions.ts`:
```ts
export async function logDpsRead(solicitacaoId: string): Promise<void> {
  await logAuditEvent("beneficio_solicitacao_dps.lida", {
    solicitacao_id: solicitacaoId,
    acessou_detalhe: true,
  });
}
```

Chamada do `carregarDetalhe` existente (o wrapper usado pelo modal detalhe): se o resultado inclui `dps !== null`, chamar `logDpsRead(id)` antes de retornar. Não falha a leitura se o audit falhar — só loga erro em console.

- [ ] **Step 6: Verificar com typecheck + lint**

```bash
npm run typecheck && npm run lint
```

- [ ] **Step 7: Commit**

```bash
git add app/\(app\)/rh/beneficios/solicitacoes/actions.ts lib/auth/audit.ts
git commit -m "feat(beneficios): action solicitarBeneficio valida DPS + logDpsRead"
```

---

### Task 5: Wizard passo 3 — captura DPS

**Files:**
- Modify: `app/(app)/perfil/solicitar-beneficio-modal.tsx`
- Create: `app/(app)/perfil/_dps/painel-dps.tsx` — componente do passo 3 (accordion por pessoa).
- Create: `app/(app)/perfil/_dps/accordion-pessoa-dps.tsx` — uma accordion (titular ou dep).
- Create: `app/(app)/perfil/_dps/use-rascunho-dps.ts` — hook de localStorage com debounce.

**Interfaces:**
- Consumes: `DPS_PERGUNTAS`, `DpsPessoaPayload` de T2. `BeneficioComExigeDps` de T3. `solicitarBeneficio` estendida de T4.
- Produces:
  - Wizard ganha passo 3 condicional. Indicador cresce de 2 pra 3 chips: "Plano" → "Dependentes" → "Saúde".
  - `PainelDps` controla o estado DPS de todas as pessoas (1 titular + N deps). Recebe `pessoas: Array<{ tipo, nome, sbd_index }>` + `valor: Record<pessoaKey, DpsPessoaPayload>` + `onChange`.
  - `AccordionPessoaDps` renderiza UMA pessoa: altura/peso → IMC calculado, radio quick-path, toggles S/N se SIM path, textarea de detalhe por SIM, checkbox veracidade.
  - `useRascunhoDps({beneficioId, colaboradorId})` lê/grava `localStorage` com chave `dps-rascunho-${beneficioId}-${colaboradorId}`, debounce 2s, limpa ao submit.

- [ ] **Step 1: Criar `use-rascunho-dps.ts`**

Hook React:
```ts
export function useRascunhoDps({ beneficioId, colaboradorId }: {
  beneficioId: string | null;
  colaboradorId: string;
}): {
  carregar: () => Record<string, DpsPessoaPayload> | null;
  salvar: (state: Record<string, DpsPessoaPayload>) => void;
  limpar: () => void;
};
```

Implementação: chave = `dps-rascunho-${beneficioId}-${colaboradorId}` — quando `beneficioId=null`, retorna null em `carregar` e noop em `salvar`. Debounce de 2s via `setTimeout` com cleanup. `limpar()` remove a chave.

- [ ] **Step 2: Criar `accordion-pessoa-dps.tsx`**

Props:
```ts
{ pessoaNome: string; valor: DpsPessoaPayload; onChange: (next: DpsPessoaPayload) => void; }
```

Corpo:
- Grid altura/peso + IMC derivado inline (fórmula `peso / (altura/100)^2`, 2 casas decimais, badge colorido baseado em faixas: <18.5 baixo, 18.5-24.9 normal, 25-29.9 sobrepeso, 30+ obesidade — labels discretos).
- RadioGroup: "Respondo NÃO a todas as 25 perguntas" / "Alguma resposta é SIM".
- Se SIM:
  - Lista scrollável de 25 linhas (`DPS_PERGUNTAS.map(...)`). Cada linha: índice + texto + `<ToggleGroup>` com N / S.
  - Para cada resposta `'S'`, `<Textarea>` inline "Descreva" (`maxLength={500}`, obrigatório).
- Checkbox "Declaro que as informações acima são verdadeiras e completas." (controla `veracidade_aceita`).

Deriva flag de completude:
```ts
const completa = useMemo(() => validarDpsPessoa(valor), [valor]);
```
onde `validarDpsPessoa` checa: altura+peso presentes, (respondeu_tudo_nao OU pelo menos um SIM), cada SIM tem detalhe não-vazio, veracidade_aceita === true. Exportar `validarDpsPessoa` do mesmo arquivo pra reusar em `painel-dps.tsx`.

- [ ] **Step 3: Criar `painel-dps.tsx`**

Props:
```ts
{
  pessoas: Array<{ chave: string; tipo: 'titular' | 'dependente'; nome: string; sbd_index: number | null }>;
  valores: Record<string, DpsPessoaPayload>;
  onChange: (next: Record<string, DpsPessoaPayload>) => void;
}
```

Renderiza um `<Accordion>` com uma seção por pessoa. Cabeçalho mostra nome + badge de completude (verde se `validarDpsPessoa(valores[chave])=true`, cinza senão). Dentro de cada seção, `<AccordionPessoaDps />`.

Fornece: handler `onPessoaChange(chave, next)` que atualiza o `valores[chave]` imutavelmente.

- [ ] **Step 4: Integrar passo 3 no `solicitar-beneficio-modal.tsx`**

Mudanças:
- Estado novo: `const [dpsState, setDpsState] = useState<Record<string, DpsPessoaPayload>>({})`.
- Hook: `const rascunho = useRascunhoDps({ beneficioId, colaboradorId });` — colaboradorId vem como prop nova (ou extraído da session via wrapper — usar prop pra ficar puro).
- Indicador de passos: array de chips agora depende de `beneficioExigeDps`:
  ```ts
  const totalPassos = beneficioExigeDps ? 3 : 2;
  ```
- Avanço do passo 2 → 3: se `!beneficioExigeDps`, submit direto (comportamento atual). Se sim, abre passo 3.
- No passo 3:
  - Construir `pessoas` a partir do `titular` (nome do colaborador — prop nova) + cada dep selecionado (existente: nome do `dependentesExistentes[i].nome`; novo: `dependentesNovos[i].nome`, `sbd_index` = i na ordem em que vão virar linhas de `solicitacao_beneficio_dependente`).
  - Renderizar `<PainelDps pessoas={...} valores={dpsState} onChange={setDpsState} />`.
  - Rodapé: "Voltar" + "Enviar solicitação" (habilitado só se `pessoas.every(p => validarDpsPessoa(dpsState[p.chave]))`).
- No `useEffect([beneficioId])`:
  - Tentar `rascunho.carregar()`. Se retornou state, hidratar `setDpsState`. Senão, inicializar com defaults (altura=null, respondeu_tudo_nao=true, respostas={}, detalhes={}, veracidade_aceita=false).
- No `useEffect([dpsState])`: `rascunho.salvar(dpsState)` (hook já faz debounce).
- No `handleEnviar` (submit final):
  - Se `beneficioExigeDps`: montar `payload.dps` a partir de `dpsState` ordenado (titular primeiro, deps na ordem de `sbd_index`).
  - Após `res.ok`: `rascunho.limpar()` antes de `onClose` + `router.refresh`.

- [ ] **Step 5: Passar props novas em `card-beneficios.tsx`**

Receber `colaboradorNome: string` + `colaboradorId: string` novos (puxar em `page.tsx` se não disponíveis). Repassar ao modal.

- [ ] **Step 6: Verificar com typecheck + lint + build**

```bash
npm run typecheck && npm run lint && npm run build
```

- [ ] **Step 7: Verificação visual (mental trace)**

- Plano sem exige_dps (Bradesco Dental): wizard tem 2 passos; submit funciona igual. **Verificar que a chave de rascunho muda ao trocar o plano no passo 1.**
- Plano com exige_dps (SulAmérica): wizard tem 3 passos; passo 3 aparece. Com "tudo não" + altura/peso + veracidade → botão Enviar libera. Com qualquer SIM sem detalhe → bloqueado. Com veracidade desmarcada → bloqueado.
- Troca de plano no passo 1 (SulAmérica → Bradesco): rascunho da SulAmérica não vaza pro Bradesco. (Chave diferente.)
- Fecha aba e reabre: passo 3 continua com o que foi digitado.

- [ ] **Step 8: Commit**

```bash
git add app/\(app\)/perfil/solicitar-beneficio-modal.tsx app/\(app\)/perfil/_dps/ app/\(app\)/perfil/card-beneficios.tsx app/\(app\)/perfil/page.tsx
git commit -m "feat(perfil/beneficios): wizard passo 3 — DPS SulAmerica com rascunho local"
```

---

### Task 6: Modal detalhe (RH) — seção "Declarações de saúde"

**Files:**
- Modify: `app/(app)/rh/beneficios/solicitacoes/modal-detalhe-solicitacao-beneficio.tsx`
- Create: `app/(app)/rh/beneficios/solicitacoes/_dps/tabela-dps.tsx`

**Interfaces:**
- Consumes: `SolicitacaoBeneficioCompleta.dps` (T3), `DPS_PERGUNTAS` (T2). `logDpsRead` já chamado dentro de `carregarDetalhe` por T4 — modal não chama direto.
- Produces:
  - `TabelaDps({ dps }: { dps: DpsPessoa[] })` renderiza uma tabela compacta com Pessoa | IMC | Status (chip) | SIM em (lista clicável de `q#`).
  - Click em `q7 ▸` abre popover com texto do detalhe.
  - Modal detalhe renderiza `<TabelaDps dps={completa.dps} />` quando `completa.dps !== null`, logo abaixo do bloco Dependentes.

- [ ] **Step 1: Criar `tabela-dps.tsx`**

Props: `{ dps: DpsPessoa[] }`.

Estrutura:
- Tabela `table-fixed` + `colgroup` com 4 colunas (Pessoa 50%, IMC 15%, Status 20%, SIM em 15%).
- Chip de Status: verde "Todas NÃO" se `respondeu_tudo_nao===true`; âmbar "N perguntas SIM" senão (contagem = número de `'S'` em `respostas`).
- "SIM em": se nenhum SIM, mostra "—". Senão, lista de tags `q7`, `q14` etc. Cada tag é botão que dispara popover.
- `<Popover>` por tag mostra o detalhe textual de `detalhes.qN`. Reusar shadcn Popover; `avoidCollisions=false` + `side="top"`.
- IMC com micro-badge cinza indicando faixa (<18.5 Baixo / 18.5-24.9 Normal / 25-29.9 Sobrepeso / 30+ Obesidade) — labels neutros, sem emoji.

- [ ] **Step 2: Integrar no modal detalhe**

Em `modal-detalhe-solicitacao-beneficio.tsx`, após o bloco "Dependentes" existente:
```tsx
{completa.dps !== null && (
  <section className="mt-6">
    <h3 className="text-sm font-semibold mb-2">Declarações de saúde</h3>
    <TabelaDps dps={completa.dps} />
  </section>
)}
```

Sem botões de edição — RH não altera DPS pela UI (invariante do design: só colaborador edita, enquanto pendente).

- [ ] **Step 3: Verificar que o `logDpsRead` é chamado pelo wrapper**

Trace mental ou grep em `actions.ts`: `carregarDetalhe` → chama `carregarSolicitacaoCompleta` → se `dps !== null` → chama `logDpsRead(id)`. Já foi feito em T4; conferir só pela certeza.

- [ ] **Step 4: Verificar com typecheck + lint + build**

```bash
npm run typecheck && npm run lint && npm run build
```

- [ ] **Step 5: Verificação visual (mental trace)**

- Solicitação de plano sem exige_dps: seção não aparece.
- Solicitação com DPS "tudo não" em 3 pessoas: tabela mostra 3 linhas, todas chip verde, "SIM em" = "—".
- Solicitação com 1 dependente respondendo SIM em q7 (hérnia): chip âmbar "1 pergunta SIM", tag `q7` clicável abre popover com o texto "hérnia de disco desde 2020".
- Via MCP: `select * from audit_events where acao = 'beneficio_solicitacao_dps.lida' order by created_at desc limit 5;` — esperar 1 linha com metadata `{solicitacao_id: ..., acessou_detalhe: true}` e **sem** campo com respostas ou detalhes.

- [ ] **Step 6: Commit**

```bash
git add app/\(app\)/rh/beneficios/solicitacoes/modal-detalhe-solicitacao-beneficio.tsx app/\(app\)/rh/beneficios/solicitacoes/_dps/
git commit -m "feat(rh/beneficios): modal detalhe mostra DPS com popover por pergunta"
```

---

### Task 7: Geração de PDF da DPS pra download pelo RH

**Files:**
- Create: `app/(app)/rh/beneficios/solicitacoes/_dps/gerar-pdf-dps.ts` — função server que recebe `solicitacao_id` e devolve Buffer/Uint8Array do PDF.
- Create: `app/(app)/rh/beneficios/solicitacoes/_dps/baixar-pdf-dps-action.ts` — server action que verifica permissão, chama `gerar-pdf-dps`, devolve blob.
- Modify: `modal-detalhe-solicitacao-beneficio.tsx` — adicionar botão "Baixar DPS em PDF" na seção Declarações de saúde.

**Interfaces:**
- Consumes: `carregarSolicitacaoCompleta`, `DPS_PERGUNTAS`, `logDpsRead`.
- Produces:
  - `gerarPdfDps(solicitacaoId: string): Promise<Uint8Array>` — pura server, roda a query fresh, formata o PDF, devolve bytes.
  - Server action `baixarPdfDps(solicitacaoId: string): Promise<{ok: true, filename: string, bytes: string} | {ok: false, message: string}>` — bytes como base64 pro cliente renderizar.
  - Botão no modal detalhe que chama a action + dispara download via `URL.createObjectURL`.

- [ ] **Step 1: Descobrir lib de PDF do projeto**

Grep por `jsPDF` e `@react-pdf/renderer` em `package.json` + pelas rotas de recibo de férias:
- `grep -r "jsPDF\|react-pdf" --include=package.json .` e procurar em `app/(app)/rh/ferias/` por qualquer função que gere PDF.
- Se já há lib, reaproveitar. Se não, instalar `jspdf` (mais leve, suficiente pra DPS).

- [ ] **Step 2: Criar `gerar-pdf-dps.ts`**

Função server, sem `"use server"` (helper puro):
```ts
export async function gerarPdfDps(solicitacaoId: string, tenantId: string): Promise<Uint8Array>;
```

Implementação:
- Chama `carregarSolicitacaoCompleta(solicitacaoId, tenantId)` fresh. Se null ou `dps===null`, lança erro.
- Monta PDF:
  - Cabeçalho: logo SulAmérica (texto, sem imagem pra evitar dependência de asset), título "Declaração Pessoal de Saúde — Solicitação #ABCD".
  - Para cada pessoa: nome + tipo (Titular/Dependente), altura/peso/IMC.
  - Tabela com 25 linhas: `n | pergunta | S/N | detalhe (se SIM)`.
  - Rodapé: "Declarado em DD/MM/AAAA HH:MM" + "O signatário declara que as informações são verdadeiras e completas."
- Retorna bytes (`doc.output('arraybuffer')` → `new Uint8Array(ab)`).

**Nunca cachear** — gerado a cada chamada da query fresh.

- [ ] **Step 3: Criar `baixarPdfDps` server action**

Em arquivo novo ou dentro do `actions.ts` existente:
```ts
"use server";
export async function baixarPdfDps(solicitacaoId: string): Promise<ActionResult_Bytes>;
```

Lógica:
- `requireSession()` + `assertRh(role)`.
- Pegar `tenantId` da session.
- Chamar `gerarPdfDps(solicitacaoId, tenantId)`.
- Converter bytes → base64 string.
- `logDpsRead(solicitacaoId)` — gerar PDF conta como leitura.
- Retornar `{ok: true, filename: \`dps-solicitacao-${solicitacaoId.slice(0,8)}.pdf\`, bytes: base64 }`.
- Em erro: `{ok: false, message: err.message}`.

- [ ] **Step 4: Botão no modal detalhe**

Em `modal-detalhe-solicitacao-beneficio.tsx`, dentro da seção "Declarações de saúde" após `<TabelaDps />`:
```tsx
<Button
  variant="outline"
  onClick={async () => {
    const res = await baixarPdfDps(row.id);
    if (!res.ok) { setErro(res.message); return; }
    const blob = new Blob([Uint8Array.from(atob(res.bytes), c => c.charCodeAt(0))], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = res.filename;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  }}
>
  Baixar DPS em PDF
</Button>
```

- [ ] **Step 5: Verificar com typecheck + lint + build**

```bash
npm run typecheck && npm run lint && npm run build
```

- [ ] **Step 6: Verificação visual (mental trace)**

- RH clica "Baixar DPS em PDF" numa solicitação com dps=null → botão NÃO aparece (condicional à seção).
- RH clica numa solicitação com DPS → download inicia, arquivo `dps-solicitacao-XXXXXXXX.pdf` abre com todas as 25 perguntas + respostas + detalhes.
- Via MCP: `select count(*) from audit_events where acao = 'beneficio_solicitacao_dps.lida' and metadata->>'solicitacao_id' = '<id>';` — esperar ≥2 (uma pela abertura do modal, uma pelo PDF).
- Colaborador edita DPS após recusa (fluxo futuro) e RH baixa de novo → PDF reflete dado atual, não o anterior (confirma "nunca cacheia" do bulletin point 5 do Review Focus).

- [ ] **Step 7: Commit**

```bash
git add app/\(app\)/rh/beneficios/solicitacoes/_dps/ app/\(app\)/rh/beneficios/solicitacoes/modal-detalhe-solicitacao-beneficio.tsx app/\(app\)/rh/beneficios/solicitacoes/actions.ts
git commit -m "feat(rh/beneficios): gera e baixa PDF da DPS pra enviar à SulAmerica"
```

---

## Verificação final (whole-feature)

Após a Task 7:
- `npm run typecheck && npm run lint && npm run build` → tudo limpo.
- Fluxo end-to-end manual:
  1. Colaborador em `/perfil` → solicita SulAmérica Direto + 1 dependente novo → wizard mostra passo 3 → preenche altura/peso + "tudo não" + veracidade → envia.
  2. RH em `/rh/beneficios/solicitacoes` → abre o detalhe → vê seção "Declarações de saúde" com 2 pessoas, chip "Todas NÃO" em ambas → clica "Baixar DPS em PDF" → PDF baixa.
  3. RH aprova → vínculo criado, dependente materializado → DPS fica histórico vinculado à solicitação aprovada (tabela não é mexida após aprovação).
- Audit: `select acao, metadata from audit_events where acao like 'beneficio_solicitacao%' order by created_at desc limit 10;` — eventos `criada` (com `exige_dps:true, dps_completa:true`), `dps.lida` (2x), `aprovada`. **Nenhum campo com conteúdo de resposta.**
- Fluxo Bradesco Dental (exige_dps=false): wizard continua com 2 passos. Modal detalhe não mostra seção de saúde. Botão de PDF ausente.
