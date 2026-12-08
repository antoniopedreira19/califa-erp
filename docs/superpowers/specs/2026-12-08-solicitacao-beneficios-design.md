# Design — Solicitação de benefícios pelo colaborador

**Data:** 2026-12-08
**Autor:** Antonio + Claude
**Status:** aprovado em brainstorming, aguardando plano

## Intent

Hoje o módulo de benefícios é totalmente admin-driven: RH entra no perfil de cada colaborador, cria vínculo manualmente em `colaborador_beneficio`, cadastra dependente no banco. O colaborador não participa — e na página de perfil dele, a seção "Benefícios" fica num placeholder "Você ainda não tem benefícios" mesmo quando tem.

Queremos virar isso: o colaborador vê seus benefícios ativos no perfil e pede novo benefício (para si ou para dependente) por um modal wizard. Essa solicitação cai numa fila no módulo `/rh/beneficios`, o RH aprova com um clique, e a aprovação materializa o vínculo — pronto pra entrar na próxima folha.

## Why

- **Tirar atrito operacional do RH.** Hoje toda inclusão de dependente passa por "colaborador manda WhatsApp pra Adriana → ela cadastra no sistema". Isso perde pedido, atrasa, e deixa o colaborador sem visibilidade do que foi feito.
- **Dar ao colaborador autonomia no perfil.** O mesmo perfil que já tem solicitação de férias, dados pessoais, documentos — faz sentido ser o lugar onde ele pede benefício.
- **Preparar o módulo para dependente novo.** A tabela `dependentes` tem uniq `(tenant_id, cpf)`. Se o colaborador cadastra dependente na solicitação e ela é recusada, não queremos deixar pessoa órfã no banco — por isso o dependente só é materializado após aprovação do RH.

## Goals

1. Religar o `CardBeneficios` do perfil para mostrar benefícios e dependentes realmente ativos do colaborador logado.
2. Botão "Solicitar benefício" no card, abrindo modal wizard de 2 passos (plano → dependentes).
3. Tabela `solicitacao_beneficio` + `solicitacao_beneficio_dependente` com RLS correta (colaborador vê/cria as suas; RH+admin vê todas do tenant).
4. Tab "Solicitações" em `/rh/beneficios` com badge de pendentes, tabela clicável, modal de detalhe com aprovar/recusar.
5. RPC `aprovar_solicitacao_beneficio` atômica: cria dependente novo (se houver) → `colaborador_beneficio` → `colaborador_beneficio_dependente`.
6. Auditoria dos 3 eventos: `beneficio_solicitacao.criada`, `.aprovada`, `.recusada`.

## Non-goals

- Troca de operadora / upgrade de plano (ex: Direto → Especial) — segue manual pelo RH.
- Edição ou cancelamento de solicitação já aprovada. Enquanto está `pendente` o colaborador pode cancelar; depois, não.
- Notificação por e-mail/WhatsApp ao colaborador quando solicitação é aprovada/recusada. Fica para fase futura — por ora o status aparece no `CardBeneficios` no próximo render.
- Chat RT entre colaborador e RH (padrão freelancers). Não aqui.
- Aprovação em lote. Uma por vez, é volume baixo.

## Anti-goals

- **Nunca materializar dependente antes da aprovação.** Se materializar na solicitação, uma recusa deixa pessoa órfã e o uniq `(tenant_id, cpf)` quebra se o colaborador tentar pedir de novo depois.
- **Nunca deixar o colaborador escolher `modo_custeio`.** É decisão do RH, não tem como o colaborador saber a política da empresa.
- **Nunca abrir fluxo paralelo para dependente de plano que o colaborador não tem como titular.** Dependente existe no contexto de um vínculo do titular — não pode ser "incluir filho na SulAmérica" se o titular não é da SulAmérica.

## Constraints

- **Padrão de referência é o de férias**, não freelancers. Dialog modal, UPDATE direto no status, badge simples na tab, callback de refresh. Ver `app/(app)/rh/ferias/`.
- **CLAUDE.md:** toda tabela nova com `tenant_id`, RLS, GRANT para `authenticated` (nunca `anon`), índice em FK importante, `logAuditEvent` nos eventos de negócio.
- **PII:** fixture/teste usa CPF `111.444.777-35` (DV válido) e `190.000.NNN-00` (sintético) — nunca CPF real.
- **Ortografia pt-BR correta em toda string visível.**
- **Tipos à mão em `lib/types.ts`** (projeto não tem tipos gerados).
- **Performance:** queries do card e da lista de solicitações em `Promise.all`, sem embed pesado.

## Approaches consideradas

**A) Padrão férias — Dialog modal + wizard + UPDATE status** ✅ **escolhida**
- Pros: casa com o pedido ("modal centralizado grande"), volume de solicitações é baixo, código do `ModalDetalheSolicitacao` de férias é curto e já tem o shape (preview → aprovar → callback), colaborador tem fluxo linear sem overengineering.
- Cons: sem chat de ida e volta — se o RH precisa pedir esclarecimento, hoje vira "recusa com motivo".
- Veredito: **vence pelo encaixe com o pedido** e pela simplicidade de manutenção.

**B) Padrão freelancers — Popover lateral + chat RT + aprovação em lote**
- Pros: comunicação rica entre colaborador e RH.
- Cons: exagerado. Volume baixo. Mantém Realtime subscription viva. Adiciona superfície de bug. Usuário pediu modal centralizado grande — isso vai contra.
- Descartada.

**C) Sem solicitação — colaborador cadastra direto, RH valida depois**
- Pros: zero fila.
- Cons: materializa dependente antes de validar, quebra uniq em recusa. Perde o controle operacional que é a razão da feature. Não resolve o problema.
- Descartada.

## Design

### Schema novo

Migration nova: `supabase/migrations/20261208000001_solicitacao_beneficio.sql`.

```sql
-- Tabela header
create table public.solicitacao_beneficio (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  colaborador_id uuid not null references public.colaboradores(id) on delete restrict,
  beneficio_id uuid not null references public.beneficios(id) on delete restrict,
  status solicitacao_beneficio_status not null default 'pendente',
  motivo_recusa text,
  modo_custeio_aprovado beneficio_modo_custeio,     -- preenchido na aprovação
  data_inicio_aprovado date,                         -- preenchido na aprovação
  observacao_colaborador text,                       -- livre, do solicitante
  observacao_rh text,                                -- livre, de quem aprovou/recusou
  created_by uuid not null references public.profiles(id),
  resolvido_por uuid references public.profiles(id),
  resolvido_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create type solicitacao_beneficio_status as enum ('pendente', 'aprovada', 'recusada', 'cancelada');

-- Dependentes pedidos nesta solicitação
create table public.solicitacao_beneficio_dependente (
  id uuid primary key default gen_random_uuid(),
  solicitacao_id uuid not null references public.solicitacao_beneficio(id) on delete cascade,
  -- Caminho A: dependente já existe no cadastro
  dependente_id uuid references public.dependentes(id) on delete restrict,
  -- Caminho B: dependente novo, materializado na aprovação
  nome text,
  cpf text,
  data_nascimento date,
  parentesco text,
  observacao text,
  created_at timestamptz not null default now(),

  constraint sbd_xor_dep check (
    (dependente_id is not null and nome is null and cpf is null and data_nascimento is null and parentesco is null)
    or
    (dependente_id is null and nome is not null and cpf is not null and data_nascimento is not null and parentesco is not null)
  )
);

create index idx_solb_tenant on public.solicitacao_beneficio(tenant_id);
create index idx_solb_colaborador on public.solicitacao_beneficio(colaborador_id);
create index idx_solb_status on public.solicitacao_beneficio(status) where status = 'pendente';
create index idx_sbd_solicitacao on public.solicitacao_beneficio_dependente(solicitacao_id);

create trigger trg_solb_updated_at before update on public.solicitacao_beneficio
  for each row execute function public.fn_set_updated_at();
```

**Por que dependente dentro da solicitação pode ser referência OU payload:** se o colaborador já tem filho cadastrado no plano dental e quer incluir no plano de saúde, faz sentido referenciar o `dependentes.id` existente. Se é dependente novo, o payload fica congelado na solicitação e só vira linha em `dependentes` após aprovação. O check `sbd_xor_dep` garante que exatamente um dos dois caminhos esteja preenchido.

### RLS

`solicitacao_beneficio`:
- **SELECT:** `is_tenant_admin(tenant_id) OR is_tenant_rh(tenant_id) OR is_colaborador_proprio(colaborador_id)`
- **INSERT:** `is_colaborador_proprio(colaborador_id) AND status = 'pendente'` (colaborador só cria pendente para si)
- **UPDATE:** só RH/admin, exceto cancelamento próprio (`is_colaborador_proprio(colaborador_id) AND status = 'pendente' AND NEW.status = 'cancelada'`)
- **DELETE:** nenhum (nada é apagado — segue histórico)

`solicitacao_beneficio_dependente`:
- **SELECT:** mesmo da solicitação pai (via exists)
- **INSERT:** mesmo da solicitação pai, apenas enquanto `status = 'pendente'`
- **UPDATE/DELETE:** só RH/admin

GRANT `authenticated` em ambas. Nada para `anon`.

### RPC de aprovação

`aprovar_solicitacao_beneficio(p_solicitacao_id uuid, p_modo_custeio beneficio_modo_custeio, p_data_inicio date, p_observacao_rh text default null)`
- SECURITY DEFINER, `set search_path = public`.
- Valida: caller é `is_tenant_admin` ou `is_tenant_rh` do tenant da solicitação; solicitação está `pendente`.
- Dentro de uma transação:
  1. Para cada `solicitacao_beneficio_dependente` com payload (sem `dependente_id`): INSERT em `dependentes` → captura id.
  2. INSERT em `colaborador_beneficio` com `(tenant_id, colaborador_id, beneficio_id, modo_custeio=p_modo_custeio, data_inicio=p_data_inicio, created_by=auth.uid())`.
  3. Para cada dependente (referenciado ou materializado): INSERT em `colaborador_beneficio_dependente` com `data_inicio=p_data_inicio`.
  4. UPDATE `solicitacao_beneficio` SET `status='aprovada', modo_custeio_aprovado=..., data_inicio_aprovado=..., resolvido_por=auth.uid(), resolvido_em=now()`.
  5. RETURN `jsonb_build_object('ok', true, 'vinculo_id', ...)`.
- Em caso de violação de uniq `(colaborador_id, beneficio_id WHERE data_fim IS NULL)` ou `(tenant_id, cpf)` em `dependentes`: RAISE EXCEPTION com mensagem clara ("Colaborador já tem vínculo ativo neste plano" / "CPF de dependente já cadastrado").

Recusar NÃO precisa de RPC — é UPDATE simples via server action (padrão férias). Cancelar também: UPDATE simples.

### Server actions

Arquivo novo: `app/(app)/rh/beneficios/solicitacoes/actions.ts`.

- `solicitarBeneficio(payload)` — chamada pelo colaborador no perfil. Payload: `{ beneficio_id, observacao?, dependentes: Array<{ dependente_id?: string } | { nome, cpf, data_nascimento, parentesco, observacao? }> }`. Infere `colaborador_id` do session. INSERT em `solicitacao_beneficio` + N inserts em `solicitacao_beneficio_dependente`. Audit `beneficio_solicitacao.criada`. `revalidatePath('/perfil')` + `revalidatePath('/rh/beneficios')`.
- `aprovarSolicitacaoBeneficio(id, modo_custeio, data_inicio, observacao_rh?)` — chama a RPC. Audit `beneficio_solicitacao.aprovada`. Revalidate as duas rotas.
- `recusarSolicitacaoBeneficio(id, motivo)` — UPDATE direto. Audit `beneficio_solicitacao.recusada`. Revalidate.
- `cancelarSolicitacaoBeneficio(id)` — chamada pelo colaborador. UPDATE direto (via RLS só funciona se `is_colaborador_proprio` e status pendente). Audit `beneficio_solicitacao.cancelada`. Revalidate.

Padrão de retorno: `{ ok: true, id? } | { ok: false, message }`. Validação via Zod no topo de cada action.

### UI

**1. `app/(app)/perfil/card-beneficios.tsx` — religar + botão**
- Remover o gate `if (!resumo || resumo.vinculos.length === 0) → placeholder`. Em vez disso: sempre renderizar o card; se `vinculos.length === 0`, mostrar texto curto "Você ainda não tem benefícios ativos." no corpo; se tem, lista existente.
- Adicionar no header do card: `<Button onClick={() => setOpen(true)}>Solicitar benefício</Button>` (padrão do botão de férias).
- Nova seção embaixo: "Solicitações em análise" — lista compacta de `solicitacao_beneficio` do colaborador com status `pendente`. Mostra nome do plano + badge de status + botão "Cancelar".
- Se há recusada recente (últimos 30 dias), mostra também em "Solicitações resolvidas" com motivo visível.

**2. `app/(app)/perfil/solicitar-beneficio-modal.tsx` — novo**
- Dialog shadcn, `max-w-3xl`, altura fixa (`h-[640px]` com `overflow-auto` nos passos). Wizard 2 passos com indicador.
- **Passo 1 — plano:**
  - `Select` (shadcn) com planos ativos do tenant que o colaborador ainda não tem como titular. Agrupado por `tipo` (Saúde / Odontológico).
  - `Textarea` opcional de observação.
  - Footer: "Cancelar" + "Próximo".
- **Passo 2 — quem entra:**
  - Radio: "Só eu (titular)" / "Incluir dependentes".
  - Se "Incluir dependentes": lista os `dependentes` já cadastrados do colaborador (checkbox por linha, mostrando nome + parentesco + idade). Botão "Cadastrar novo dependente" empilha mini-form embaixo com campos `nome, cpf (com máscara), data_nascimento, parentesco (Select: cônjuge/filho/filha/outro), observação`.
  - Validação: se "Incluir dependentes" marcado, exigir pelo menos um.
  - Footer: "Voltar" + "Enviar solicitação".
- Pós-submit: `setOpen(false)` + `router.refresh()`.

**3. `app/(app)/rh/beneficios/page.tsx` — nova tab**
- Adicionar tab "Solicitações" às tabs existentes (Quadro, Catálogo, Fechamentos).
- Badge de contagem de pendentes na tab, padrão do `rh/ferias/page.tsx:56-69`.

**4. `app/(app)/rh/beneficios/solicitacoes/` — novo folder**
- `page.tsx`: carrega solicitações do tenant, render `<TabelaSolicitacoes>`.
- `tabela-solicitacoes.tsx`: cliente, tabela `table-fixed` + `colgroup` (regra `docs/09-identidade-visual-ui.md`). Colunas: Colaborador, Plano, # Dependentes, Pedido em, Status (chip colorido). Linha clicável abre `ModalDetalheSolicitacaoBeneficio`.
- `modal-detalhe-solicitacao-beneficio.tsx`: Dialog shadcn. Mostra: dados do colaborador, plano pedido, lista de dependentes (nome/parentesco/CPF mascarado/idade), observação do colaborador. Se status=pendente: dois botões — "Recusar" (abre textarea de motivo inline) e "Aprovar" (abre inline: `Select modo_custeio` com default `rateado`, `DatePicker data_inicio` com default 1º dia do próximo mês). Chama o action correspondente. Se status≠pendente: só visualização (quem aprovou, quando, modo, data_inicio).

### Queries

Arquivo `lib/queries/solicitacao-beneficio.ts`:
- `listarSolicitacoesDoColaborador(tenantId, colaboradorId, { apenasRecentes?: boolean })` — para o card.
- `listarSolicitacoesDoTenant(tenantId, { status?: Status[] })` — para a tab RH.
- `contarPendentes(tenantId)` — para o badge.
- `carregarSolicitacaoCompleta(id)` — para o modal detalhe (header + dependentes + dados do colaborador + nome do plano).

Toda query puxa em `Promise.all` quando precisa de agregação.

### Tipos

`lib/types.ts`:
```ts
export type SolicitacaoBeneficioStatus = 'pendente' | 'aprovada' | 'recusada' | 'cancelada';

export interface SolicitacaoBeneficio {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  beneficio_id: string;
  status: SolicitacaoBeneficioStatus;
  motivo_recusa: string | null;
  modo_custeio_aprovado: BeneficioModoCusteio | null;
  data_inicio_aprovado: string | null;
  observacao_colaborador: string | null;
  observacao_rh: string | null;
  created_by: string;
  resolvido_por: string | null;
  resolvido_em: string | null;
  created_at: string;
  updated_at: string;
}

export interface SolicitacaoBeneficioDependenteExistente {
  id: string;
  solicitacao_id: string;
  dependente_id: string;
  nome: null; cpf: null; data_nascimento: null; parentesco: null; observacao: null;
}

export interface SolicitacaoBeneficioDependenteNovo {
  id: string;
  solicitacao_id: string;
  dependente_id: null;
  nome: string; cpf: string; data_nascimento: string; parentesco: string; observacao: string | null;
}

export type SolicitacaoBeneficioDependente = SolicitacaoBeneficioDependenteExistente | SolicitacaoBeneficioDependenteNovo;
```

### Auditoria

Chamadas em cada action:
- `logAuditEvent('beneficio_solicitacao.criada', { solicitacao_id, beneficio_id, qtde_dependentes })`
- `logAuditEvent('beneficio_solicitacao.aprovada', { solicitacao_id, vinculo_id, modo_custeio, data_inicio })`
- `logAuditEvent('beneficio_solicitacao.recusada', { solicitacao_id, motivo })`
- `logAuditEvent('beneficio_solicitacao.cancelada', { solicitacao_id, cancelada_por_colaborador: true })`

## Decisões de design (minor, tomadas pelo autor em revisão)

- **Resolução de `colaborador_id` no server action.** `requireSession()` devolve `user_id` e `activeTenant.id`, não `colaborador_id`. O server action chama o helper canônico já usado no fluxo de férias (mesmo padrão de `app/(app)/rh/ferias/actions.ts`) para resolver `colaborador WHERE user_id = session.user.id AND tenant_id = session.activeTenant.id`. Se não houver colaborador vinculado (ex: usuário puro admin sem `colaboradores.user_id`), action retorna `{ ok: false, message: 'Usuário logado não é colaborador deste tenant.' }`.
- **Sócio / usuário sem colaborador vinculado no perfil.** O server component de `/perfil` já faz esse lookup antes de montar os cards. Se não há `colaborador_id`, o `CardBeneficios` não é renderizado (comportamento consistente com o resto do perfil). Sem edge case novo.
- **Quem vê a tab "Solicitações" em `/rh/beneficios`.** Apenas `administrador` e `rh`. Financeiro não entra — o pedido foi explícito ("aprovação do RH"). O gate da tab segue o mesmo padrão do redirect existente em `app/(app)/rh/beneficios/page.tsx`.
- **`data_inicio` do dependente ao materializar.** Usa `p_data_inicio` do vínculo (data em que entra na proteção da empresa), não `current_date` da aprovação. A entidade "pessoa" nasce para o sistema no mesmo dia em que começa a ser coberta — isso é o que o fechamento mensal usa para calcular faixa etária e proporcionalidade.
- **Query nova para planos disponíveis.** `listarBeneficiosDisponiveisParaSolicitacao(tenantId, colaboradorId)` em `lib/queries/beneficios.ts`: retorna `beneficios` ativos do tenant subtraindo aqueles em que o colaborador já tem vínculo com `data_fim IS NULL`. Usada apenas no passo 1 do modal do perfil.

## Validação de CPF duplicado no server action (pré-RPC)

Antes do INSERT na solicitação, o action `solicitarBeneficio` valida cada dependente novo contra `dependentes` existentes do tenant:

- **CPF existe para o MESMO colaborador** (ativo ou soft-deleted): rejeita com `"Você já tem um dependente cadastrado com este CPF. Selecione-o na lista em vez de criar um novo."` — a UI deve ter mostrado o dependente existente na lista do passo 2; o colaborador deveria ter marcado o checkbox em vez de digitar.
- **CPF existe para OUTRO colaborador do tenant**: rejeita com `"Este CPF já está cadastrado como dependente de outro colaborador. Fale com o RH."` — caso raro (ex: filho compartilhado entre dois colaboradores da mesma empresa); RH resolve manualmente.
- **CPF não existe**: segue para INSERT normal, materializado só na aprovação.

Com essa validação prévia, a RPC `aprovar_solicitacao_beneficio` não precisa tratar violação do uniq `(tenant_id, cpf)` em `dependentes` — já estaria coberto no momento da solicitação.

## O que fica para o builder

- Padronizar máscara de CPF no input do dependente — usar o mesmo util que o `modal-novo-dependente.tsx` do módulo de benefícios.
- Mapa de cores do `status` chip — reaproveitar o helper de chip de férias, adaptando os 4 status.
- Confirmar o nome exato de `createClient` em `lib/supabase/server.ts` e `requireSession` em `lib/auth/session.ts` — o design assume o mesmo que `app/(app)/rh/ferias/actions.ts` usa.
- Se `is_colaborador_proprio()` não existir no banco (as policies de `colaborador_beneficio` já a usam, então deve existir — confirmar na migration original antes de criar duplicata), reaproveitar; senão, criar com assinatura equivalente a `is_tenant_rh`.

## Checagem final de performance

- `CardBeneficios` já roda em `Promise.all` via `resumoBeneficiosDoColaborador`. Adicionar `listarSolicitacoesDoColaborador` à mesma composição no server component do perfil.
- Tabela de solicitações em `/rh/beneficios/solicitacoes`: query única, sem embed pesado. Agregar `qtde_dependentes` por `count` em subquery, não embed.
- Nenhum `<Link>` novo em lista grande; modal e tabela não geram prefetch.
- `revalidatePath` nas duas rotas afetadas por cada mutation.
