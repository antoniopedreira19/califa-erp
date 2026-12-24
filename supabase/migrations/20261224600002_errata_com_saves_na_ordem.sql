-- =====================================================================
-- A errata do save depois da errata que a levou (decisão 359)
--
-- As duas nascem na mesma transação, e `created_at` (o `now()` dela) saía
-- igual. O histórico da planilha, a revisão da abertura e a devolução leem
-- as erratas por essa ordem: empatadas, o save podia aparecer antes da linha
-- que ele marca. A do save passa a valer 1 ms depois (2 ms no segundo lote).
--
-- `jobs_erratas` não tem policy de UPDATE, e continua sem: quem acerta é a
-- função abaixo, SECURITY DEFINER, que só mexe em errata de save criada por
-- quem chama, na mesma transação e no mesmo job da errata.
-- =====================================================================

create or replace function public.errata_de_save_vem_depois(p_errata uuid, p_lote uuid, p_passo integer)
returns void
language sql
security definer
set search_path to 'public', 'pg_temp'
as $function$
  update public.jobs_erratas s
     set created_at = e.created_at + make_interval(secs => p_passo / 1000.0)
    from public.jobs_erratas e
   where e.id = p_errata
     and s.job_id = e.job_id
     and s.created_at = e.created_at
     and s.created_at = now()
     and s.created_by = (select auth.uid())
     and s.id in (select a.errata_id from public.saves_aprovacoes a where a.lote_id = p_lote);
$function$;

comment on function public.errata_de_save_vem_depois(uuid, uuid, integer) is
  'Decisão 359: põe a errata do save logo depois da errata registrada na mesma transação.';

create or replace function public.registrar_errata_com_saves(
  p_job_id uuid,
  p jsonb,
  p_saves jsonb,
  p_substitui_pronta boolean default false
)
returns jsonb
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_res     jsonb;
  v_novas   jsonb;
  s         jsonb;
  v_pedidos jsonb;
  v_lote    uuid;
  v_lotes   jsonb := '[]'::jsonb;
begin
  if p_substitui_pronta then
    v_res := public.registrar_errata_substituindo_pronta(p_job_id, p);
  else
    v_res := public.registrar_errata_do_job(p_job_id, p);
  end if;
  v_novas := coalesce(v_res->'novas', '{}'::jsonb);

  -- Um pedido por tipo (gerar, consumir). A linha criada nesta errata vem
  -- pela chave dela e vira o id que acabou de nascer.
  for s in select * from jsonb_array_elements(coalesce(p_saves, '[]'::jsonb))
  loop
    select jsonb_agg(
             case when v_novas ? (x->>'linha')
                  then jsonb_set(x, '{linha}', v_novas->(x->>'linha'))
                  else x end
             order by n)
      into v_pedidos
      from jsonb_array_elements(coalesce(s->'pedidos', '[]'::jsonb)) with ordinality as t(x, n);
    v_lote := public.save_pedir_lote(p_job_id, v_pedidos, s->'numeros', s->'errata');
    v_lotes := v_lotes || to_jsonb(v_lote);
    perform public.errata_de_save_vem_depois((v_res->>'errata_id')::uuid, v_lote, jsonb_array_length(v_lotes));
  end loop;

  return v_res || jsonb_build_object('lotes', v_lotes);
end;
$function$;

revoke all on function public.errata_de_save_vem_depois(uuid, uuid, integer) from public, anon;
grant execute on function public.errata_de_save_vem_depois(uuid, uuid, integer) to authenticated, service_role;
