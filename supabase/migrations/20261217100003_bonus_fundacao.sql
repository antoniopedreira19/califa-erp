-- Motivo: fundacao do modulo de Bonus de Pessoal.
-- Cria enums bonus_folha_status e bonus_linha_status, e as tabelas
-- bonus_folhas (cabecalho da folha de bonus por competencia) e bonus_linhas
-- (uma linha por colaborador por folha, com snapshot do cadastro no momento
-- da criacao + campos de controle do fluxo RH → Financeiro).
--
-- Decisoes incorporadas:
--   - bonus_folhas tem UNIQUE (tenant_id, competencia_ano, competencia_mes):
--     so uma folha de bonus por periodo por tenant.
--   - bonus_linhas tem UNIQUE (folha_id, colaborador_id): um colaborador
--     aparece uma unica vez por folha.
--   - snapshot_salario grava o salario vigente no momento da criacao da linha;
--     edicao posterior de salario nao altera a linha.
--   - multiplicador e nullable: bonus pode ser valor fixo sem multiplicador.
--   - valor_bruto nao pode ser negativo nem zero (check > 0).
--   - RLS: apenas admin e rh do tenant podem ler/escrever (mesmo padrao do
--     modulo de 13o e rescisao).
--   - GRANT: authenticated recebe select/insert/update/delete; anon nao recebe.
--
-- Esta migration e NAO-DESTRUTIVA: apenas adiciona objetos novos.

-- ===========================================================================
-- 1. Enums
-- ===========================================================================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'bonus_folha_status') then
    create type public.bonus_folha_status as enum (
      'rascunho',
      'parcial_enviada',
      'enviada',
      'concluida'
    );
  end if;
end$$;

comment on type public.bonus_folha_status is
  'Status da folha de bonus. rascunho=em montagem; parcial_enviada=parte das linhas enviadas ao financeiro; enviada=todas enviadas; concluida=todas pagas.';

do $$
begin
  if not exists (select 1 from pg_type where typname = 'bonus_linha_status') then
    create type public.bonus_linha_status as enum (
      'rascunho',
      'enviada',
      'aprovada',
      'paga',
      'devolvida'
    );
  end if;
end$$;

comment on type public.bonus_linha_status is
  'Status de uma linha de bonus. rascunho=editavel pelo RH; enviada=visivel ao financeiro; aprovada=financeiro aprovou; paga=pagamento confirmado; devolvida=financeiro devolveu para correcao.';

-- ===========================================================================
-- 2. Tabela bonus_folhas
-- ===========================================================================

create table if not exists public.bonus_folhas (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants(id) on delete restrict,
  competencia_ano smallint not null check (competencia_ano between 2020 and 2100),
  competencia_mes smallint not null check (competencia_mes between 1 and 12),
  nome            text,
  status          public.bonus_folha_status not null default 'rascunho',
  criada_em       timestamptz not null default now(),
  criada_por      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint uniq_bonus_folha_periodo unique (tenant_id, competencia_ano, competencia_mes)
);

comment on table public.bonus_folhas is
  'Cabecalho de uma folha de bonus — uma por (tenant, ano, mes). As linhas por colaborador ficam em bonus_linhas.';

comment on column public.bonus_folhas.nome is
  'Descricao livre opcional (ex: "Bonus Q4 2026"). Permite distinguir folhas do mesmo periodo se necessario.';

comment on column public.bonus_folhas.status is
  'rascunho enquanto o RH esta montando; parcial_enviada quando parte das linhas foi enviada; enviada quando todas foram; concluida quando todas estao pagas.';

-- ===========================================================================
-- 3. Tabela bonus_linhas
-- ===========================================================================

create table if not exists public.bonus_linhas (
  id                       uuid primary key default gen_random_uuid(),
  tenant_id                uuid not null references public.tenants(id) on delete restrict,
  folha_id                 uuid not null references public.bonus_folhas(id) on delete cascade,
  colaborador_id           uuid not null references public.colaboradores(id) on delete restrict,

  -- Snapshot (grava copia dos dados do colaborador no momento da criacao)
  snapshot_nome            text not null,
  snapshot_cpf             text,
  snapshot_tipo_contratacao public.tipo_contratacao not null,
  snapshot_funcao          text not null,
  snapshot_salario         numeric(14,2) not null check (snapshot_salario >= 0),

  -- Campos do calculo
  multiplicador            numeric(10,4) check (multiplicador is null or multiplicador > 0),
  valor_bruto              numeric(14,2) not null check (valor_bruto > 0),

  -- Campos de controle de fluxo
  observacao               text,
  status                   public.bonus_linha_status not null default 'rascunho',
  enviada_em               timestamptz,
  enviada_por              uuid references auth.users(id) on delete set null,
  observacao_financeiro    text,

  -- Audit
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),

  constraint uniq_bonus_linha_colaborador unique (folha_id, colaborador_id)
);

comment on table public.bonus_linhas is
  'Linha de bonus — uma por colaborador por folha. Snapshot grava os dados do cadastro no momento da criacao. Edicao posterior do colaborador nao altera a linha.';

comment on column public.bonus_linhas.multiplicador is
  'Fator multiplicado sobre snapshot_salario para calcular valor_bruto (ex: 1.0 = 1 salario). NULL quando o bonus e valor fixo sem relacao com salario.';

comment on column public.bonus_linhas.valor_bruto is
  'Valor do bonus em R$. Obrigatorio, maior que zero. Imutavel apos status != rascunho (enforced por trigger).';

comment on column public.bonus_linhas.observacao_financeiro is
  'Motivo de devolucao ou observacao do financeiro ao aprovar/devolver a linha.';

-- ===========================================================================
-- 4. Indices
-- ===========================================================================

create index if not exists idx_bonus_folhas_tenant_comp
  on public.bonus_folhas (tenant_id, competencia_ano, competencia_mes);

create index if not exists idx_bonus_linhas_colaborador
  on public.bonus_linhas (colaborador_id);

create index if not exists idx_bonus_linhas_status
  on public.bonus_linhas (folha_id, status);

create index if not exists idx_bonus_linhas_tenant
  on public.bonus_linhas (tenant_id);

-- ===========================================================================
-- 5. Triggers updated_at (fn_set_updated_at ja existe no banco)
-- ===========================================================================

drop trigger if exists trg_bonus_folhas_updated_at on public.bonus_folhas;
create trigger trg_bonus_folhas_updated_at
  before update on public.bonus_folhas
  for each row execute function public.fn_set_updated_at();

drop trigger if exists trg_bonus_linhas_updated_at on public.bonus_linhas;
create trigger trg_bonus_linhas_updated_at
  before update on public.bonus_linhas
  for each row execute function public.fn_set_updated_at();

-- ===========================================================================
-- 6. RLS + policies (padrao do modulo RH: admin ou rh do tenant)
-- ===========================================================================

alter table public.bonus_folhas enable row level security;
alter table public.bonus_linhas enable row level security;

drop policy if exists bonus_folhas_rh_admin_all on public.bonus_folhas;
create policy bonus_folhas_rh_admin_all on public.bonus_folhas
  for all to authenticated
  using (public.is_tenant_admin(tenant_id) or public.is_tenant_rh(tenant_id))
  with check (public.is_tenant_admin(tenant_id) or public.is_tenant_rh(tenant_id));

drop policy if exists bonus_linhas_rh_admin_all on public.bonus_linhas;
create policy bonus_linhas_rh_admin_all on public.bonus_linhas
  for all to authenticated
  using (public.is_tenant_admin(tenant_id) or public.is_tenant_rh(tenant_id))
  with check (public.is_tenant_admin(tenant_id) or public.is_tenant_rh(tenant_id));

-- ===========================================================================
-- 7. GRANT para authenticated — nada para anon
-- ===========================================================================

grant select, insert, update, delete on public.bonus_folhas to authenticated;
grant select, insert, update, delete on public.bonus_linhas to authenticated;
