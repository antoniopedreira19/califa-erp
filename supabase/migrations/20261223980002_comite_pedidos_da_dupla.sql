-- Decisão 354 — Quais pedidos pedem duas aprovações (23/12/2026).
--
-- A caixa de Aprovações sabia que o pedido era de Pagamentos Atrasados lendo
-- o job embutido no pedido. Mas o membro de Aprovações com papel de produtor
-- não lê pela RLS os jobs de que não participa: o job vinha nulo e a caixa
-- mostrava o pedido como se bastasse uma aprovação (o banco recusaria a
-- aprovação sozinha, mas a tela enganava). Achado na conferência no Sandbox.
--
-- A regra não pode depender do que a RLS deixa ver: esta função responde,
-- para uma lista de pedidos, quais estão sob a regra das duas aprovações,
-- pela mesma régua de `comite_dupla_do_job`. Só lê; só para membro do
-- tenant; só os pedidos do próprio tenant.
--
-- Aditiva: uma função nova. EXECUTE para `authenticated`, nada para `anon`.

create or replace function public.comite_pedidos_da_dupla(p_tenant_id uuid, p_pedido_ids uuid[])
returns table (pedido_id uuid)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.id
    from public.comite_pedidos p
    join public.jobs j on j.id = p.job_id and j.tenant_id = p.tenant_id
    join public.comite_dupla_config c on c.tenant_id = p.tenant_id
   where public.is_tenant_member(p_tenant_id)
     and p.tenant_id = p_tenant_id
     and p.id = any (coalesce(p_pedido_ids, '{}'))
     and p.tipo = 'pp'
     and c.ligada
     and c.obrigatorio_id is not null
     and c.projeto_financeiro_id is not null
     and j.de_pagamentos
     and j.projeto_financeiro_id = c.projeto_financeiro_id
     and exists (select 1 from public.comite_dupla_outros o where o.tenant_id = c.tenant_id);
$$;
comment on function public.comite_pedidos_da_dupla(uuid, uuid[]) is
  'Decisão 354: dos pedidos dados, os que pedem duas aprovações (job sob a regra), sem depender da RLS de jobs de quem lê. Só lê.';

revoke all on function public.comite_pedidos_da_dupla(uuid, uuid[]) from public, anon;
grant execute on function public.comite_pedidos_da_dupla(uuid, uuid[]) to authenticated;
