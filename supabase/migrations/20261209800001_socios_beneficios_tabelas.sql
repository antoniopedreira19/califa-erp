-- Migration: Benefícios dos Sócios — tabelas do fluxo paralelo
-- Spec: docs/superpowers/specs/2026-12-09-beneficios-socios-design.md
-- Plan: docs/superpowers/plans/2026-12-09-beneficios-socios.md (Task 1)
--
-- Materializa 3 tabelas isoladas para controle manual dos benefícios dos sócios
-- (colaboradores com tipo_contratacao='socio') + família + casos externos (titular
-- não-colaborador, como parente coberto pelo plano).
-- É fluxo totalmente paralelo ao de benefícios da folha: NÃO entra em colaborador_beneficio,
-- NÃO entra em vw_dre_despesa_pessoal_ajustada_mensal, NÃO cria avulsa automática de operadora.
-- Página read-only operacional só exibe o valor a abater; o abatimento acontece fora do sistema.
-- Zero mudança destrutiva: tabelas novas, enum novo, índices, RLS, grants.
-- Regra B11 (sócios excluídos do fluxo de benefícios da folha) CONTINUA valendo.

begin;

-- =============================================================================
-- 1. ENUM socios_parentesco (escopo próprio, sem reuso do enum de dependentes)
-- =============================================================================

create type public.socios_parentesco as enum (
  'titular',
  'conjuge',
  'filho',
  'outro'
);

comment on type public.socios_parentesco is
  'Parentesco de um beneficiário dentro de uma família de sócio. '
  'Escopo próprio do fluxo socios_*; não reusa o enum de dependentes.';

-- =============================================================================
-- 2. TABELA socios_familias
-- =============================================================================
-- Uma linha por grupo familiar (um por sócio-titular + grupos sem colaborador).

create table public.socios_familias (
  id                      uuid primary key default gen_random_uuid(),
  tenant_id               uuid not null references public.tenants(id) on delete restrict,

  -- Caminho A: titular é um colaborador existente (ex: os 3 sócios)
  titular_colaborador_id  uuid references public.colaboradores(id) on delete restrict,

  -- Caminho B: titular é externo (parente coberto pelo plano, sem vínculo em colaboradores)
  titular_nome_externo    text,

  inicio_vigencia         date not null,
  fim_vigencia            date,
  ativo                   boolean not null default true,
  obs                     text,

  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  created_by              uuid references public.profiles(id),
  updated_by              uuid references public.profiles(id),

  -- XOR: exatamente um caminho preenchido
  constraint socios_familias_titular_check check (
    (titular_colaborador_id is not null and titular_nome_externo is null)
    or (titular_colaborador_id is null and titular_nome_externo is not null)
  )
);

comment on table public.socios_familias is
  'Famílias de sócios para controle paralelo de benefícios. '
  'Fluxo manual, read-only operacional, não integra com folha nem DRE. '
  'Ver docs/modulos/rh/16-beneficios-socios.md.';
comment on column public.socios_familias.titular_colaborador_id is
  'FK para colaboradores quando o titular é um dos sócios cadastrados. '
  'NULL quando a família é externa (titular_nome_externo preenchido).';
comment on column public.socios_familias.titular_nome_externo is
  'Nome do titular quando a família é externa (ex: parente não-colaborador). '
  'NULL quando o titular é um colaborador cadastrado.';

create trigger trg_socios_familias_updated_at
  before update on public.socios_familias
  for each row execute function public.fn_set_updated_at();

-- =============================================================================
-- 3. TABELA socios_beneficiarios
-- =============================================================================
-- Uma linha por pessoa coberta (titular + dependentes).

create table public.socios_beneficiarios (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references public.tenants(id) on delete restrict,
  familia_id        uuid not null references public.socios_familias(id) on delete restrict,

  nome              text not null,
  cpf               text,
  data_nascimento   date not null,
  parentesco        public.socios_parentesco not null,

  inicio_vigencia   date not null,
  fim_vigencia      date,
  ativo             boolean not null default true,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid references public.profiles(id),
  updated_by        uuid references public.profiles(id)
);

comment on table public.socios_beneficiarios is
  'Pessoas cobertas pelo benefício dentro de cada família de sócio '
  '(titular + cônjuge + filhos + outros). CPF é opcional para flexibilidade '
  'em cadastro inicial; validações de formato ficam no app.';

create trigger trg_socios_beneficiarios_updated_at
  before update on public.socios_beneficiarios
  for each row execute function public.fn_set_updated_at();

-- =============================================================================
-- 4. TABELA socios_beneficios_mensais
-- =============================================================================
-- Lançamento manual por competência (o que a fatura da operadora traz todo mês).

create table public.socios_beneficios_mensais (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references public.tenants(id) on delete restrict,
  beneficiario_id   uuid not null references public.socios_beneficiarios(id) on delete restrict,

  competencia       date not null,
  plano_nome        text not null,
  premio_base       numeric(12,2) not null,
  valor_cobrado     numeric(12,2) not null,
  obs               text,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid references public.profiles(id),
  updated_by        uuid references public.profiles(id),

  constraint sbm_competencia_primeiro_dia check (extract(day from competencia) = 1),
  constraint sbm_valores_nao_negativos    check (premio_base >= 0 and valor_cobrado >= 0),
  constraint sbm_unique_beneficiario_comp_plano unique (beneficiario_id, competencia, plano_nome)
);

comment on table public.socios_beneficios_mensais is
  'Lançamento manual do valor cobrado da operadora, por beneficiário, competência '
  'e plano. É o valor que deve ser abatido do que o sócio recebe (operação externa). '
  'Nunca entra em DRE, folha, avulsa automática ou colaborador_beneficio.';
comment on column public.socios_beneficios_mensais.competencia is
  'Primeiro dia do mês (check constraint). Ex: 2026-12-01.';
comment on column public.socios_beneficios_mensais.plano_nome is
  'Nome livre do plano (ex: "SulAmerica 50618-EXECUTIVO"). Texto livre proposital: '
  'o valor da fatura real diverge dos preços tabelados em beneficio_faixas_preco '
  '(liminares, reajustes), e amarrar FK ao catálogo trava a UI.';

-- =============================================================================
-- 5. ÍNDICES
-- =============================================================================

create index idx_socios_familias_tenant_ativo
  on public.socios_familias(tenant_id, ativo);
create index idx_socios_familias_titular_colab
  on public.socios_familias(titular_colaborador_id)
  where titular_colaborador_id is not null;

create index idx_socios_beneficiarios_familia
  on public.socios_beneficiarios(familia_id);
create index idx_socios_beneficiarios_tenant_ativo
  on public.socios_beneficiarios(tenant_id, ativo);

create index idx_socios_beneficios_mensais_tenant_comp
  on public.socios_beneficios_mensais(tenant_id, competencia);
create index idx_socios_beneficios_mensais_beneficiario
  on public.socios_beneficios_mensais(beneficiario_id);

-- =============================================================================
-- 6. HABILITA RLS
-- =============================================================================

alter table public.socios_familias            enable row level security;
alter table public.socios_beneficiarios       enable row level security;
alter table public.socios_beneficios_mensais  enable row level security;

-- =============================================================================
-- 7. POLICIES — todas: admin + RH + financeiro leem/escrevem; DELETE só admin
-- =============================================================================
-- Usa (select auth.uid()) via helpers is_tenant_admin/is_tenant_rh/is_tenant_financeiro
-- (regra transversal de performance, CLAUDE.md §PERFORMANCE).
-- Padrão idêntico ao do resto do módulo — ver 20261208010001_solicitacao_beneficio.sql.

-- -- socios_familias -----------------------------------------------------------

create policy "sel_socios_familias_admin_rh_fin"
  on public.socios_familias for select
  using (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_tenant_financeiro(tenant_id)
  );

create policy "ins_socios_familias_admin_rh_fin"
  on public.socios_familias for insert
  with check (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_tenant_financeiro(tenant_id)
  );

create policy "upd_socios_familias_admin_rh_fin"
  on public.socios_familias for update
  using (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_tenant_financeiro(tenant_id)
  )
  with check (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_tenant_financeiro(tenant_id)
  );

create policy "del_socios_familias_admin"
  on public.socios_familias for delete
  using (public.is_tenant_admin(tenant_id));

-- -- socios_beneficiarios ------------------------------------------------------

create policy "sel_socios_beneficiarios_admin_rh_fin"
  on public.socios_beneficiarios for select
  using (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_tenant_financeiro(tenant_id)
  );

create policy "ins_socios_beneficiarios_admin_rh_fin"
  on public.socios_beneficiarios for insert
  with check (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_tenant_financeiro(tenant_id)
  );

create policy "upd_socios_beneficiarios_admin_rh_fin"
  on public.socios_beneficiarios for update
  using (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_tenant_financeiro(tenant_id)
  )
  with check (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_tenant_financeiro(tenant_id)
  );

create policy "del_socios_beneficiarios_admin"
  on public.socios_beneficiarios for delete
  using (public.is_tenant_admin(tenant_id));

-- -- socios_beneficios_mensais -------------------------------------------------

create policy "sel_socios_bm_admin_rh_fin"
  on public.socios_beneficios_mensais for select
  using (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_tenant_financeiro(tenant_id)
  );

create policy "ins_socios_bm_admin_rh_fin"
  on public.socios_beneficios_mensais for insert
  with check (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_tenant_financeiro(tenant_id)
  );

create policy "upd_socios_bm_admin_rh_fin"
  on public.socios_beneficios_mensais for update
  using (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_tenant_financeiro(tenant_id)
  )
  with check (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_tenant_financeiro(tenant_id)
  );

create policy "del_socios_bm_admin_rh_fin"
  on public.socios_beneficios_mensais for delete
  using (
    public.is_tenant_admin(tenant_id)
    or public.is_tenant_rh(tenant_id)
    or public.is_tenant_financeiro(tenant_id)
  );
  -- Lançamento mensal é operacional e refeito: delete liberado pros 3 papéis.

-- =============================================================================
-- 8. GRANTS
-- =============================================================================

grant select, insert, update, delete on public.socios_familias            to authenticated;
grant select, insert, update, delete on public.socios_beneficiarios       to authenticated;
grant select, insert, update, delete on public.socios_beneficios_mensais  to authenticated;

revoke all on public.socios_familias            from anon;
revoke all on public.socios_beneficiarios       from anon;
revoke all on public.socios_beneficios_mensais  from anon;

commit;
