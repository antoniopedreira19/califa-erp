-- Correção de dado (22/12/2026, pedido do Tiago): os quatro jobs da Una BH
-- voltam ao código UNA, e continuam no cliente Ânima.
--
-- A migration 20261222900009 passou os jobs para a Ânima e, pela regra da
-- decisão 215 (o código segue a sigla do cliente), deu a eles códigos ANI. A
-- planilha do financeiro guarda o código do job e já tem UNA-1002/26 e
-- UNA-1003/26, com o cliente Ânima: lá, todo job da Una BH é assim, do 1º ao
-- 4º trimestre. O Tiago definiu que o código tem de bater com a planilha.
--
-- O que muda: só `jobs.codigo`, pelo de/para gravado nos eventos da troca.
-- Cliente, marca, orçamentos, projetos, notas, títulos e baixas não mudam.
-- ANI-1020 a ANI-1023 continuam em `codigos_de_job_usados`: número usado não
-- volta (decisão 215). Nenhum job nasceu com eles.
--
-- Tudo ou nada, e rodar de novo não faz nada.

do $$
declare
  v_ator   constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2'; -- Tiago, quem pediu
  v_via    constant text := 'migration 20261222900010';
  v_troca  constant text := 'migration 20261222900009';
  v_tenant uuid;
  v_job    record;
  v_jobs   uuid[];
  v_antes  text;
  v_depois text;
begin
  set local lock_timeout = '5s';

  select id into v_tenant from public.tenants where nome = 'Agência California';

  -- Os jobs da troca que ainda estão com o código novo.
  select array_agg(j.id order by j.codigo) into v_jobs
    from public.jobs j
    join public.audit_events a on a.entidade_id = j.id::text
   where j.tenant_id = v_tenant and a.tenant_id = v_tenant
     and a.acao = 'job.cliente_trocado' and a.metadata ->> 'via' = v_troca
     and j.codigo = a.metadata ->> 'codigo';
  if v_jobs is null then
    raise notice 'Os jobs já estão com o código da planilha ou não existem neste banco: nada a fazer.';
    return;
  end if;
  if cardinality(v_jobs) <> 4 then
    raise exception 'Esperava 4 jobs com o código novo e achei %.', cardinality(v_jobs);
  end if;
  perform 1 from public.jobs where id = any(v_jobs) order by id for update;

  select md5(string_agg((to_jsonb(j) - '{codigo,updated_at}'::text[])::text, '|' order by j.id)) into v_antes
    from public.jobs j where j.id = any(v_jobs);

  for v_job in
    select j.id, j.codigo, a.metadata ->> 'codigo_anterior' as codigo_da_planilha
      from public.jobs j
      join public.audit_events a on a.entidade_id = j.id::text
     where j.id = any(v_jobs) and a.acao = 'job.cliente_trocado' and a.metadata ->> 'via' = v_troca
     order by j.codigo
  loop
    -- O código antigo tem de ser do próprio job.
    if not exists (select 1 from public.codigos_de_job_usados u
                    where u.tenant_id = v_tenant and u.codigo = v_job.codigo_da_planilha and u.job_id = v_job.id) then
      raise exception '%: o código % não é deste job.', v_job.codigo, v_job.codigo_da_planilha;
    end if;
    update public.jobs set codigo = v_job.codigo_da_planilha where id = v_job.id;
    insert into public.audit_events (tenant_id, actor_user_id, acao, entidade_tipo, entidade_id, metadata)
    values (v_tenant, v_ator, 'job.codigo_devolvido', 'job', v_job.id::text, jsonb_build_object(
      'codigo_anterior', v_job.codigo, 'codigo', v_job.codigo_da_planilha,
      'motivo', 'O código do job tem de ser o da planilha do financeiro', 'via', v_via));
  end loop;

  select md5(string_agg((to_jsonb(j) - '{codigo,updated_at}'::text[])::text, '|' order by j.id)) into v_depois
    from public.jobs j where j.id = any(v_jobs);
  if v_antes is distinct from v_depois then
    raise exception 'Mudou algo além do código; nada foi feito.';
  end if;
  if (select array_agg(codigo order by codigo) from public.jobs where id = any(v_jobs))
     is distinct from array['UNA-1001/26', 'UNA-1002/26', 'UNA-1003/26', 'UNA-1004/26'] then
    raise exception 'Os códigos não voltaram aos da planilha; nada foi feito.';
  end if;
end $$;
