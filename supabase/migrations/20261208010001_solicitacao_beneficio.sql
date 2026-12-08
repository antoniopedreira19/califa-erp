-- Migration: Solicitação de Benefício pelo Colaborador
-- Spec: docs/superpowers/specs/2026-12-08-solicitacao-beneficios-design.md §Schema novo + §RLS
-- Plan: .superpowers/sdd/2026-12-08-solicitacao-beneficios/task-1-brief.md
--
-- Materializa as tabelas de fila de solicitação de benefício, que permitem ao colaborador
-- pedir novo benefício (para si ou para dependente) via perfil, sem precisar de intervenção
-- prévia do RH. A aprovação do RH, via RPC na Task 3, é que materializa o vínculo real.
-- Zero mudança destrutiva: tabelas novas, enum novo, índices, RLS, grants.

begin;

-- =============================================================================
-- 1. ENUM solicitacao_beneficio_status
-- =============================================================================
-- Criado ANTES das tabelas que o referenciam.

create type public.solicitacao_beneficio_status as enum (
  'pendente',
  'aprovada',
  'recusada',
  'cancelada'
);

comment on type public.solicitacao_beneficio_status is
  'Ciclo de vida de uma solicitação de benefício feita pelo colaborador. '
  'pendente → aprovada (RH aprova) ou recusada (RH recusa) ou cancelada (colaborador cancela enquanto pendente).';

-- =============================================================================
-- 2. TABELA solicitacao_beneficio (cabeçalho / header)
-- =============================================================================

create table public.solicitacao_beneficio (
  id                     uuid primary key default gen_random_uuid(),
  tenant_id              uuid not null references public.tenants(id) on delete restrict,
  colaborador_id         uuid not null references public.colaboradores(id) on delete restrict,
  beneficio_id           uuid not null references public.beneficios(id) on delete restrict,
  status                 public.solicitacao_beneficio_status not null default 'pendente',
  motivo_recusa          text,
  modo_custeio_aprovado  public.beneficio_modo_custeio,     -- preenchido na aprovação pelo RH
  data_inicio_aprovado   date,                               -- preenchido na aprovação pelo RH
  observacao_colaborador text,                               -- livre, escrito pelo solicitante
  observacao_rh          text,                               -- livre, escrito por quem aprovou/recusou
  created_by             uuid not null references public.profiles(id),
  resolvido_por          uuid references public.profiles(id),
  resolvido_em           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

comment on table public.solicitacao_beneficio is
  'Fila de solicitações de benefício feitas pelos colaboradores. '
  'Uma linha por pedido. O RH aprova ou recusa; a aprovação materializa o vínculo via RPC aprovar_solicitacao_beneficio (Task 3). '
  'Histórico nunca apagado — sem DELETE policy.';
comment on column public.solicitacao_beneficio.modo_custeio_aprovado is
  'Modo de custeio definido pelo RH no momento da aprovação. NULL enquanto pendente/recusada/cancelada.';
comment on column public.solicitacao_beneficio.data_inicio_aprovado is
  'Data de início do vínculo definida pelo RH. NULL enquanto pendente/recusada/cancelada.';
comment on column public.solicitacao_beneficio.observacao_colaborador is
  'Campo livre para o colaborador contextualizar o pedido (ex: "para incluir dependente no plano dental").';
comment on column public.solicitacao_beneficio.resolvido_por is
  'Perfil do RH ou admin que aprovou ou recusou. NULL enquanto pendente ou cancelada.';

create trigger trg_solb_updated_at
  before update on public.solicitacao_beneficio
  for each row execute function public.fn_set_updated_at();

-- =============================================================================
-- 3. TABELA solicitacao_beneficio_dependente (dependentes pedidos na solicitação)
-- =============================================================================

create table public.solicitacao_beneficio_dependente (
  id              uuid primary key default gen_random_uuid(),
  solicitacao_id  uuid not null references public.solicitacao_beneficio(id) on delete cascade,

  -- Caminho A: dependente já cadastrado no banco
  dependente_id   uuid references public.dependentes(id) on delete restrict,

  -- Caminho B: dependente novo — materializado em dependentes APENAS na aprovação
  nome            text,
  cpf             text,
  data_nascimento date,
  parentesco      text,
  observacao      text,

  created_at      timestamptz not null default now(),

  -- XOR: exatamente um caminho preenchido
  constraint sbd_xor_dep check (
    (
      dependente_id is not null
      and nome is null
      and cpf is null
      and data_nascimento is null
      and parentesco is null
    )
    or
    (
      dependente_id is null
      and nome is not null
      and cpf is not null
      and data_nascimento is not null
      and parentesco is not null
    )
  )
);

comment on table public.solicitacao_beneficio_dependente is
  'Dependentes incluídos numa solicitação de benefício. '
  'Caminho A (dependente_id não nulo): reaproveitando dependente já cadastrado. '
  'Caminho B (payload de nome/cpf/data_nascimento/parentesco): dependente novo, '
  'materializado em public.dependentes apenas quando o RH aprovar (evita registro órfão em caso de recusa). '
  'Constraint sbd_xor_dep garante exclusividade dos caminhos.';
comment on column public.solicitacao_beneficio_dependente.cpf is
  'CPF do dependente novo (Caminho B). Nunca exposto no SELECT de colaborador sem ser dono da solicitação — RLS da tabela pai protege.';

-- =============================================================================
-- 4. ÍNDICES
-- =============================================================================

create index idx_solb_tenant      on public.solicitacao_beneficio(tenant_id);
create index idx_solb_colaborador on public.solicitacao_beneficio(colaborador_id);
-- Índice parcial: query de pendentes (badge de contagem e tab RH) é a mais quente
create index idx_solb_status      on public.solicitacao_beneficio(status) where status = 'pendente';
create index idx_sbd_solicitacao  on public.solicitacao_beneficio_dependente(solicitacao_id);

-- =============================================================================
-- 5. HABILITA RLS
-- =============================================================================

alter table public.solicitacao_beneficio            enable row level security;
alter table public.solicitacao_beneficio_dependente enable row level security;

-- =============================================================================
-- 6. POLICIES — solicitacao_beneficio
-- =============================================================================

-- SELECT: RH/admin vê todas do tenant; colaborador vê as suas
create policy "sel_solb_admin_rh_ou_proprio"
  on public.solicitacao_beneficio for select
  using (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_colaborador_proprio(colaborador_id)
  );

-- INSERT: só o próprio colaborador, apenas com status 'pendente'
create policy "ins_solb_proprio_pendente"
  on public.solicitacao_beneficio for insert
  with check (
    public.is_colaborador_proprio(colaborador_id)
    and status = 'pendente'
  );

-- UPDATE (RH/admin): pode alterar qualquer linha do tenant (aprovar, recusar, etc.)
create policy "upd_solb_admin_rh"
  on public.solicitacao_beneficio for update
  using (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
  )
  with check (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
  );

-- UPDATE (cancelamento próprio): colaborador pode cancelar apenas enquanto pendente,
-- e apenas mudando para 'cancelada'
create policy "upd_solb_cancelamento_proprio"
  on public.solicitacao_beneficio for update
  using (
    public.is_colaborador_proprio(colaborador_id)
    and status = 'pendente'
  )
  with check (
    public.is_colaborador_proprio(colaborador_id)
    and status = 'cancelada'
  );

-- DELETE: nenhum — histórico preservado

-- =============================================================================
-- 7. POLICIES — solicitacao_beneficio_dependente
-- =============================================================================

-- SELECT: via solicitação pai — mesma visibilidade
create policy "sel_sbd_via_solicitacao"
  on public.solicitacao_beneficio_dependente for select
  using (
    exists (
      select 1
        from public.solicitacao_beneficio sb
       where sb.id = solicitacao_beneficio_dependente.solicitacao_id
         and (
           public.is_tenant_admin(sb.tenant_id)
           or public.is_tenant_rh(sb.tenant_id)
           or public.is_colaborador_proprio(sb.colaborador_id)
         )
    )
  );

-- INSERT: enquanto a solicitação pai estiver pendente (colaborador criando a solicitação)
create policy "ins_sbd_via_solicitacao_pendente"
  on public.solicitacao_beneficio_dependente for insert
  with check (
    exists (
      select 1
        from public.solicitacao_beneficio sb
       where sb.id = solicitacao_beneficio_dependente.solicitacao_id
         and sb.status = 'pendente'
         and (
           public.is_tenant_admin(sb.tenant_id)
           or public.is_tenant_rh(sb.tenant_id)
           or public.is_colaborador_proprio(sb.colaborador_id)
         )
    )
  );

-- UPDATE: só RH/admin (ex: corrigir dependente antes da aprovação)
create policy "upd_sbd_admin_rh"
  on public.solicitacao_beneficio_dependente for update
  using (
    exists (
      select 1
        from public.solicitacao_beneficio sb
       where sb.id = solicitacao_beneficio_dependente.solicitacao_id
         and (
           public.is_tenant_admin(sb.tenant_id)
           or public.is_tenant_rh(sb.tenant_id)
         )
    )
  )
  with check (
    exists (
      select 1
        from public.solicitacao_beneficio sb
       where sb.id = solicitacao_beneficio_dependente.solicitacao_id
         and (
           public.is_tenant_admin(sb.tenant_id)
           or public.is_tenant_rh(sb.tenant_id)
         )
    )
  );

-- DELETE: só RH/admin
create policy "del_sbd_admin_rh"
  on public.solicitacao_beneficio_dependente for delete
  using (
    exists (
      select 1
        from public.solicitacao_beneficio sb
       where sb.id = solicitacao_beneficio_dependente.solicitacao_id
         and (
           public.is_tenant_admin(sb.tenant_id)
           or public.is_tenant_rh(sb.tenant_id)
         )
    )
  );

-- =============================================================================
-- 8. GRANTS
-- =============================================================================

grant select, insert, update on public.solicitacao_beneficio            to authenticated;
grant select, insert, update, delete on public.solicitacao_beneficio_dependente to authenticated;

revoke all on public.solicitacao_beneficio            from anon;
revoke all on public.solicitacao_beneficio_dependente from anon;

commit;
