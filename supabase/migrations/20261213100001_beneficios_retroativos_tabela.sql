-- Benefícios: lançamento de retroativos a descontar do colaborador.
--
-- Caso de uso real: fatura da Bradesco (ou SulAmérica) chega com cobranças
-- retroativas — tipicamente "dependente entrou em ago/26, só foi repercutido
-- agora em dez/26". Hoje a Kika usaria folhas_pagamento_ajustes (texto livre),
-- o que perde (1) rastreabilidade por competência_origem, (2) tratamento
-- correto na DRE de Benefícios (ADR 174 — desconto do colaborador vira
-- repasse em Pessoal), e (3) respeito ao split por vínculo (clt/pj por eixo).
--
-- Esta tabela é a fonte-verdade de retroativos. A integração com folha mora
-- em 2 migrations seguintes: (1) fn_beneficios_custo_mensal passa a devolver
-- _mensalidade + _retro + _total; (2) aplicar/ressincronizar marcam
-- cobrado_em_folha_id e lidam com reversão por rescisão.
--
-- RLS espelha folhas_pagamento_ajustes: admin + rh + financeiro leem/mexem;
-- colaborador NÃO vê (dado sensível entre RH e Financeiro). Coerente com a
-- regra de PII (memória feedback_rls_dados_pessoais).
--
-- Trigger protege retro já cobrado em folha consolidada (enviada/aprovada/
-- paga/cancelada_rescisao): UPDATE/DELETE bloqueado — Financeiro precisa
-- reprovar a folha pra abrir espaço de edição. Permite rascunho E
-- pendente_correcao (o segundo é editável pelo RH após reprovação).
--
-- 100% aditiva. Spec:
-- docs/superpowers/specs/2026-12-13-beneficios-retroativos-design.md

begin;

-- =============================================================================
-- 1. Tabela
-- =============================================================================
create table public.beneficio_retroativos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  colaborador_id uuid not null references public.colaboradores(id) on delete restrict,
  colaborador_beneficio_id uuid not null references public.colaborador_beneficio(id) on delete restrict,
  competencia_origem_ano int not null,
  competencia_origem_mes int not null check (competencia_origem_mes between 1 and 12),
  competencia_cobranca_ano int not null,
  competencia_cobranca_mes int not null check (competencia_cobranca_mes between 1 and 12),
  valor numeric(14,2) not null check (valor > 0),
  motivo text not null check (length(btrim(motivo)) > 0),
  cobrado_em_folha_id uuid references public.folhas_pagamento(id) on delete set null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  constraint retroativo_origem_antes_cobranca check (
    (competencia_origem_ano * 100 + competencia_origem_mes) <=
    (competencia_cobranca_ano * 100 + competencia_cobranca_mes)
  )
);

comment on table public.beneficio_retroativos is
  'Retroativos de operadora de benefício (Bradesco/SulAmérica) a descontar do colaborador numa competência de cobrança específica. Entra em folhas_pagamento.desconto_beneficios via fn_beneficios_custo_mensal. Spec: docs/superpowers/specs/2026-12-13-beneficios-retroativos-design.md';

comment on column public.beneficio_retroativos.competencia_origem_ano is
  'Ano da competência que está sendo cobrada retroativamente (ex: inclusão de dependente em ago/26 que só foi repercutida agora).';
comment on column public.beneficio_retroativos.competencia_origem_mes is
  'Mês da competência de origem (1..12).';
comment on column public.beneficio_retroativos.competencia_cobranca_ano is
  'Ano da competência da folha PJ onde o retro será descontado.';
comment on column public.beneficio_retroativos.competencia_cobranca_mes is
  'Mês da folha de cobrança (1..12).';
comment on column public.beneficio_retroativos.cobrado_em_folha_id is
  'FK pra folhas_pagamento da linha PJ onde o retro foi marcado como cobrado. NULL enquanto pendente. Zerado quando a linha é cancelada por rescisão (ressincronizar_salarios_pj Passo 0).';
comment on column public.beneficio_retroativos.motivo is
  'Descrição livre do retroativo (ex: "Inclusão de dep retroativa a ago/26", "Reajuste retroativo aplicado pela operadora").';

-- =============================================================================
-- 2. Índices
-- =============================================================================
create index retroativos_tenant_cobranca_idx
  on public.beneficio_retroativos (tenant_id, competencia_cobranca_ano, competencia_cobranca_mes);

create index retroativos_colaborador_idx
  on public.beneficio_retroativos (colaborador_id, tenant_id);

create index retroativos_vinculo_idx
  on public.beneficio_retroativos (colaborador_beneficio_id);

create index retroativos_cobrado_em_folha_idx
  on public.beneficio_retroativos (cobrado_em_folha_id)
  where cobrado_em_folha_id is not null;

-- =============================================================================
-- 3. RLS — espelha folhas_pagamento_ajustes
-- =============================================================================
alter table public.beneficio_retroativos enable row level security;

create policy beneficio_retroativos_select
  on public.beneficio_retroativos
  for select
  using (
    is_tenant_admin(tenant_id)
    or is_tenant_rh(tenant_id)
    or is_tenant_financeiro(tenant_id)
  );

create policy beneficio_retroativos_insert
  on public.beneficio_retroativos
  for insert
  with check (
    is_tenant_admin(tenant_id)
    or is_tenant_rh(tenant_id)
    or is_tenant_financeiro(tenant_id)
  );

create policy beneficio_retroativos_update
  on public.beneficio_retroativos
  for update
  using (
    is_tenant_admin(tenant_id)
    or is_tenant_rh(tenant_id)
    or is_tenant_financeiro(tenant_id)
  )
  with check (
    is_tenant_admin(tenant_id)
    or is_tenant_rh(tenant_id)
    or is_tenant_financeiro(tenant_id)
  );

create policy beneficio_retroativos_delete
  on public.beneficio_retroativos
  for delete
  using (
    is_tenant_admin(tenant_id)
    or is_tenant_rh(tenant_id)
    or is_tenant_financeiro(tenant_id)
  );

grant select, insert, update, delete on public.beneficio_retroativos to authenticated;

-- =============================================================================
-- 4. Trigger: protege retro já cobrado em folha consolidada
-- =============================================================================
create or replace function public.fn_retroativo_bloqueia_edit_se_folha_consolidada()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_status public.folha_linha_status;
begin
  if (TG_OP = 'UPDATE' or TG_OP = 'DELETE') and OLD.cobrado_em_folha_id is not null then
    select status into v_status
      from public.folhas_pagamento
     where id = OLD.cobrado_em_folha_id;
    -- Permite edição enquanto folha está editável (RH ou Financeiro-reprovou).
    -- Bloqueia em enviada/aprovada/paga/cancelada_rescisao.
    if v_status is not null and v_status not in ('rascunho','pendente_correcao') then
      raise exception 'retroativo_imutavel_folha_% (retro ja cobrado em folha % que esta % — Financeiro precisa reprovar primeiro)',
        v_status, OLD.cobrado_em_folha_id, v_status;
    end if;
  end if;
  return coalesce(NEW, OLD);
end;
$$;

create trigger trg_retroativo_bloqueia_edit_se_folha_consolidada
  before update or delete on public.beneficio_retroativos
  for each row execute function public.fn_retroativo_bloqueia_edit_se_folha_consolidada();

commit;
