-- Decisão 311 (14/12/2026): o título da folha diz se a linha tem NF anexada
-- (campo calculado do PostgREST, `contas_avulsas.folha_com_nf`). A baixa e a
-- conciliação só oferecem a retenção na fonte quando tem: a retenção vem da
-- NF. Só faz trabalho na linha de folha (`folha_id` preenchido).
create or replace function public.folha_com_nf(c public.contas_avulsas)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select c.folha_id is not null
     and c.tenant_id in (select public.current_tenant_ids())
     and public._nf_anexo_da_folha(c.folha_id) is not null;
$$;
revoke all on function public.folha_com_nf(public.contas_avulsas) from public, anon;
grant execute on function public.folha_com_nf(public.contas_avulsas) to authenticated;
