-- Migration: DPS SulAmérica — flag exige_dps + tabela solicitacao_beneficio_dps_pessoa
-- Design: docs/superpowers/specs/2026-12-08-dps-sulamerica-design.md §Schema e §RLS
-- Pré-requisito: 20261208010001_solicitacao_beneficio.sql (solicitacao_beneficio + solicitacao_beneficio_dependente)
--
-- Adiciona exige_dps ao catálogo de benefícios (backfill para operadora='SulAmerica Saude')
-- e cria a tabela de Declaração Pessoal de Saúde por pessoa, com RLS restrita (LGPD Art. 11
-- categoria especial): financeiro NUNCA aparece nas policies; acesso restrito a admin/rh/próprio.

begin;

-- =============================================================================
-- 1. COLUNA beneficios.exige_dps
-- =============================================================================

alter table public.beneficios
  add column exige_dps boolean not null default false;

comment on column public.beneficios.exige_dps is
  'Indica se o plano exige Declaração Pessoal de Saúde (DPS) no momento da solicitação. '
  'true para todos os planos SulAmérica (saúde); false para Bradesco Dental e demais.';

-- =============================================================================
-- 2. BACKFILL — SulAmérica exige DPS
-- =============================================================================
-- Operadora verificada via MCP em 2026-12-08: valor exato é 'SulAmerica Saude'.
-- Todos os planos dessa operadora exigem DPS; Bradesco Dental não.

update public.beneficios
   set exige_dps = true
 where operadora = 'SulAmerica Saude';

-- =============================================================================
-- 3. TABELA solicitacao_beneficio_dps_pessoa
-- =============================================================================

create table public.solicitacao_beneficio_dps_pessoa (
  id              uuid primary key default gen_random_uuid(),
  solicitacao_id  uuid not null
    references public.solicitacao_beneficio(id) on delete cascade,

  -- Identifica quem é essa pessoa dentro da solicitação
  pessoa_tipo     text not null check (pessoa_tipo in ('titular', 'dependente')),

  -- Para dependente: FK para solicitacao_beneficio_dependente
  -- (ainda não materializado em dependentes enquanto pendente)
  sbd_id          uuid
    references public.solicitacao_beneficio_dependente(id) on delete cascade,

  -- Coerência titular/dependente: XOR — titular não tem sbd_id; dependente obriga sbd_id
  constraint dps_pessoa_coerencia check (
    (pessoa_tipo = 'titular' and sbd_id is null)
    or (pessoa_tipo = 'dependente' and sbd_id is not null)
  ),

  -- Dados antropométricos para cálculo do IMC
  altura_cm       int check (altura_cm between 30 and 250),
  peso_kg         numeric(5,2) check (peso_kg between 1 and 400),

  -- IMC gerado automaticamente; null quando altura/peso não preenchidos
  imc             numeric(5,2) generated always as (
    case
      when altura_cm is not null and altura_cm > 0 and peso_kg is not null
      then round(peso_kg / power(altura_cm / 100.0, 2), 2)
      else null
    end
  ) stored,

  -- Respostas às 25 perguntas do formulário SulAmérica
  respondeu_tudo_nao  boolean not null default true,
  respostas           jsonb not null default '{}'::jsonb,
  -- shape esperado: {"q1": "N", "q2": "S", ..., "q25": "N"}
  detalhes            jsonb not null default '{}'::jsonb,
  -- shape esperado: {"q2": "varizes nas pernas desde 2020"}

  -- Declaração de veracidade (equivalente ao checkbox do Forms atual)
  veracidade_aceita   boolean not null default false,
  declarada_em        timestamptz,

  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.solicitacao_beneficio_dps_pessoa is
  'Declaração Pessoal de Saúde (DPS) por pessoa em uma solicitação de benefício SulAmérica. '
  'Uma linha por pessoa (titular + cada dependente incluído na solicitação). '
  'Dado de saúde — LGPD Art. 11 categoria especial. financeiro NUNCA acessa. '
  'Sem DELETE policy: limpeza via CASCADE do parent (solicitacao_beneficio).';
comment on column public.solicitacao_beneficio_dps_pessoa.sbd_id is
  'FK para solicitacao_beneficio_dependente. null quando pessoa_tipo=titular; obrigatório quando dependente.';
comment on column public.solicitacao_beneficio_dps_pessoa.imc is
  'Coluna gerada (stored): round(peso_kg / (altura_cm/100)^2, 2). null se altura/peso ausentes.';
comment on column public.solicitacao_beneficio_dps_pessoa.respostas is
  'JSONB com respostas às 25 perguntas. Chaves q1..q25, valores "S" ou "N".';
comment on column public.solicitacao_beneficio_dps_pessoa.detalhes is
  'JSONB com detalhes textuais para cada resposta "S". Chaves q1..q25, valor livre (max 500 chars validado no cliente).';

-- =============================================================================
-- 4. ÍNDICES
-- =============================================================================

-- Único parcial: apenas um titular por solicitação
create unique index uq_dps_pessoa_titular
  on public.solicitacao_beneficio_dps_pessoa (solicitacao_id)
  where pessoa_tipo = 'titular';

-- Único parcial: cada dependente aparece no máximo uma vez por solicitação
create unique index uq_dps_pessoa_dep
  on public.solicitacao_beneficio_dps_pessoa (sbd_id)
  where sbd_id is not null;

-- Índice regular para consultas por solicitação (JOIN mais comum)
create index idx_dps_solicitacao
  on public.solicitacao_beneficio_dps_pessoa (solicitacao_id);

-- =============================================================================
-- 5. TRIGGER updated_at
-- =============================================================================

create trigger trg_dps_updated_at
  before update on public.solicitacao_beneficio_dps_pessoa
  for each row execute function public.fn_set_updated_at();

-- =============================================================================
-- 6. HABILITA RLS
-- =============================================================================

alter table public.solicitacao_beneficio_dps_pessoa enable row level security;

-- =============================================================================
-- 7. POLICIES — solicitacao_beneficio_dps_pessoa
-- =============================================================================
-- ATENÇÃO: is_tenant_financeiro NUNCA aparece aqui. Dado de saúde = LGPD Art. 11.
-- Acesso restrito a: admin do tenant, RH do tenant, colaborador dono da solicitação.

-- SELECT: admin/rh/próprio — financeiro explicitamente excluído
create policy "sel_dps_admin_rh_ou_proprio"
  on public.solicitacao_beneficio_dps_pessoa for select
  using (
    exists (
      select 1
        from public.solicitacao_beneficio sb
       where sb.id = solicitacao_beneficio_dps_pessoa.solicitacao_id
         and (
           public.is_tenant_admin(sb.tenant_id)
           or public.is_tenant_rh(sb.tenant_id)
           or public.is_colaborador_proprio(sb.colaborador_id)
         )
    )
  );

-- INSERT: apenas o próprio colaborador, e apenas enquanto a solicitação está pendente
-- (RH não insere DPS em nome do colaborador — mantém "próprio punho" conceitual)
create policy "ins_dps_proprio_pendente"
  on public.solicitacao_beneficio_dps_pessoa for insert
  with check (
    exists (
      select 1
        from public.solicitacao_beneficio sb
       where sb.id = solicitacao_beneficio_dps_pessoa.solicitacao_id
         and sb.status = 'pendente'
         and public.is_colaborador_proprio(sb.colaborador_id)
    )
  );

-- UPDATE (próprio colaborador): pode editar enquanto solicitação pendente
create policy "upd_dps_proprio_pendente"
  on public.solicitacao_beneficio_dps_pessoa for update
  using (
    exists (
      select 1
        from public.solicitacao_beneficio sb
       where sb.id = solicitacao_beneficio_dps_pessoa.solicitacao_id
         and sb.status = 'pendente'
         and public.is_colaborador_proprio(sb.colaborador_id)
    )
  )
  with check (
    exists (
      select 1
        from public.solicitacao_beneficio sb
       where sb.id = solicitacao_beneficio_dps_pessoa.solicitacao_id
         and sb.status = 'pendente'
         and public.is_colaborador_proprio(sb.colaborador_id)
    )
  );

-- UPDATE (RH/admin): pode atualizar no contexto de recusa-com-motivo ou correção
create policy "upd_dps_admin_rh"
  on public.solicitacao_beneficio_dps_pessoa for update
  using (
    exists (
      select 1
        from public.solicitacao_beneficio sb
       where sb.id = solicitacao_beneficio_dps_pessoa.solicitacao_id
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
       where sb.id = solicitacao_beneficio_dps_pessoa.solicitacao_id
         and (
           public.is_tenant_admin(sb.tenant_id)
           or public.is_tenant_rh(sb.tenant_id)
         )
    )
  );

-- DELETE: nenhuma policy — CASCADE do parent (solicitacao_beneficio) faz a limpeza

-- =============================================================================
-- 8. GRANTS
-- =============================================================================

grant select, insert, update on public.solicitacao_beneficio_dps_pessoa to authenticated;
revoke all on public.solicitacao_beneficio_dps_pessoa from anon;

commit;
