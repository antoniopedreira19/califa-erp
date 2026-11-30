-- Ajustes avulsos por linha de folha (descontos e acréscimos).
--
-- Caso de uso real (Marisa, nov/2026): empréstimo da empresa, R$ 500 descontado
-- todo mês, novembro é o último. Hoje a Kika edita o "valor da folha" na mão e
-- some o rastro — o financeiro só vê o líquido final e ninguém sabe *por quê*.
--
-- Modelagem: 1 linha de folha → N ajustes. Cada ajuste tem tipo (desconto ou
-- acréscimo), descrição livre (o motivo que a Kika quer deixar registrado) e
-- valor positivo. O líquido que vai pro financeiro passa a ser:
--   liquido_a_pagar = salario_base - Σ descontos + Σ acréscimos
-- O `salario_base` continua sendo "valor contratado desta folha" (pós-férias,
-- pós-benefícios). Ajustes ficam separados pra manter o rastro.
--
-- RLS: mesmo gate de PII da folha (admin + rh + financeiro). Colaborador NÃO
-- vê os próprios ajustes — dado sensível (ex: "parcela empréstimo pessoal")
-- fica entre RH/financeiro. Se no futuro quiser mostrar pro colaborador, é um
-- novo policy em cima disso.
--
-- Regra de edição (quando um ajuste pode ser criado/editado/removido): não é
-- enforced aqui — fica na server action, que já conhece o status da linha e o
-- estado de benefícios_aplicado. Isso espelha como `editarLinhaFolhaRh` já
-- funciona hoje.
--
-- 100% aditiva.

begin;

create type public.folha_pagamento_ajuste_tipo as enum (
  'desconto',
  'acrescimo'
);

create table public.folhas_pagamento_ajustes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  folha_pagamento_id uuid not null references public.folhas_pagamento(id) on delete cascade,
  tipo public.folha_pagamento_ajuste_tipo not null,
  descricao text not null,
  valor numeric(14,2) not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  constraint folhas_pagamento_ajustes_valor_positivo check (valor > 0),
  constraint folhas_pagamento_ajustes_descricao_nao_vazia check (length(btrim(descricao)) > 0)
);

create index folhas_pagamento_ajustes_folha_idx
  on public.folhas_pagamento_ajustes (folha_pagamento_id);

create index folhas_pagamento_ajustes_tenant_idx
  on public.folhas_pagamento_ajustes (tenant_id);

alter table public.folhas_pagamento_ajustes enable row level security;

create policy folhas_pagamento_ajustes_select
  on public.folhas_pagamento_ajustes
  for select
  using (
    is_tenant_admin(tenant_id)
    or is_tenant_rh(tenant_id)
    or is_tenant_financeiro(tenant_id)
  );

create policy folhas_pagamento_ajustes_insert
  on public.folhas_pagamento_ajustes
  for insert
  with check (
    is_tenant_admin(tenant_id)
    or is_tenant_rh(tenant_id)
    or is_tenant_financeiro(tenant_id)
  );

create policy folhas_pagamento_ajustes_update
  on public.folhas_pagamento_ajustes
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

create policy folhas_pagamento_ajustes_delete
  on public.folhas_pagamento_ajustes
  for delete
  using (
    is_tenant_admin(tenant_id)
    or is_tenant_rh(tenant_id)
    or is_tenant_financeiro(tenant_id)
  );

grant select, insert, update, delete on public.folhas_pagamento_ajustes to authenticated;

commit;
