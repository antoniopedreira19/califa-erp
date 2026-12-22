-- Decisão 346: devolver ao GP vários envios de uma vez (a nota com vários jobs).
--
-- A nota do envio em lote (188) junta um envio por job. A devolução continua
-- sendo de cada envio, pela `rejeitar_envio_faturamento` (ADR 295), que não
-- muda. Esta função só chama aquela para cada um, na MESMA transação: ou
-- voltam todos os marcados, ou nenhum — chamando uma a uma pela tela, uma
-- recusa no meio deixaria parte devolvida.
--
-- SECURITY INVOKER: as travas, o papel e a auditoria são os da função de cada
-- envio. O erro ganha o código do job, para quem devolve saber qual recusou.

create or replace function public.devolver_envios_faturamento(p_envio_ids uuid[], p_motivo text)
 returns integer
 language plpgsql
 security invoker
 set search_path to 'public'
as $function$
declare
  v_ids uuid[];
  v_id uuid;
  v_codigo text;
begin
  select array_agg(distinct x order by x) into v_ids
    from unnest(coalesce(p_envio_ids, '{}'::uuid[])) as x
   where x is not null;

  if v_ids is null then
    raise exception 'Marque ao menos um job para devolver.';
  end if;
  if array_length(v_ids, 1) > 100 then
    raise exception 'Devolva no máximo 100 envios de cada vez.';
  end if;

  foreach v_id in array v_ids loop
    begin
      perform public.rejeitar_envio_faturamento(v_id, p_motivo);
    exception when raise_exception then
      if array_length(v_ids, 1) = 1 then
        raise;
      end if;
      select j.codigo into v_codigo
        from public.jobs_envio_faturamento e
        join public.jobs j on j.id = e.job_id
       where e.id = v_id;
      raise exception '% Nenhum envio foi devolvido.', coalesce(v_codigo || ': ', '') || sqlerrm;
    end;
  end loop;

  return array_length(v_ids, 1);
end;
$function$;

revoke all on function public.devolver_envios_faturamento(uuid[], text) from public, anon;
grant execute on function public.devolver_envios_faturamento(uuid[], text) to authenticated;
