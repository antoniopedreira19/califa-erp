-- Decisão 360: uma liberação só para a errata e o save do mesmo job.
--
-- A 359 passou a mandar a errata e o save juntos ao financeiro. Eles
-- chegavam em duas faixas da fila, e cada um tinha a sua aprovação. Agora a
-- conferência é uma: a revisão da abertura aprova a errata e todos os saves
-- que aguardam, e a devolução da errata leva os saves junto.
--
-- Só funções novas (aditiva). As de antes continuam como estão, e são elas
-- que fazem o trabalho:
--   * aprovar_saves_do_job: aprova vários envios de save do mesmo job numa
--     transação (gerar e consumir são dois envios na 359). Chama
--     decidir_lote_save e decidir_pedido_save, que conferem o papel, a linha
--     e o saldo. Não mexe na revisão: quem a encerra é o registro.
--   * devolver_errata_e_saves: cancela os saves que aguardam, devolve cada
--     linha ao que era antes do save (inclusive a dividida pelo save
--     parcial) e devolve a errata pelas funções da 333 ou da 338. Tudo ou
--     nada.
--
-- Só entram na devolução os pedidos do job aberto (momento job_aberto): o
-- financeiro ainda não os contava, e cancelar não muda os números dele. O
-- pedido que veio da abertura não nasceu com a errata e continua aguardando.

create or replace function public.aprovar_saves_do_job(
  p_job_id uuid,
  p_pedidos uuid[],
  p_totais jsonb
)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_tenant uuid;
  v_ids    uuid[];
  a        record;
  v_n      integer := 0;
begin
  select j.tenant_id into v_tenant from public.jobs j where j.id = p_job_id for no key update;
  if v_tenant is null or not public.save_job_visivel(p_job_id) then
    raise exception 'Sem acesso a este job.';
  end if;
  if not (public.is_tenant_admin(v_tenant) or public.is_tenant_financeiro(v_tenant)) then
    raise exception 'Só o administrador ou o financeiro aprova ou recusa save.';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_pedidos) x;
  if cardinality(v_ids) = 0 then
    raise exception 'Informe os saves a aprovar.';
  end if;
  if (select count(*) from public.saves_aprovacoes s
       where s.id = any (v_ids) and s.job_id = p_job_id and s.situacao = 'aguardando') <> cardinality(v_ids) then
    raise exception 'Um dos saves deste job já foi decidido ou cancelado. Recarregue a página.';
  end if;
  -- O envio em lote se aprova inteiro (decisão 325).
  if exists (
       select 1 from public.saves_aprovacoes s
        where s.job_id = p_job_id
          and s.situacao = 'aguardando'
          and not (s.id = any (v_ids))
          and s.lote_id in (select x.lote_id from public.saves_aprovacoes x
                             where x.id = any (v_ids) and x.lote_id is not null)) then
    raise exception 'O envio de save mudou enquanto você revisava. Recarregue a página.';
  end if;

  for a in
    select s.lote_id, case when s.lote_id is null then s.id end as pedido, count(*) as linhas
      from public.saves_aprovacoes s
     where s.id = any (v_ids)
     group by 1, 2
     order by min(s.enviado_em)
  loop
    if a.lote_id is not null then
      perform public.decidir_lote_save(a.lote_id, 'aprovar', null, p_totais, 'manter');
    else
      perform public.decidir_pedido_save(a.pedido, 'aprovar', null, p_totais, 'manter', null);
    end if;
    v_n := v_n + a.linhas;
  end loop;
  return v_n;
end;
$function$;

create or replace function public.devolver_errata_e_saves(
  p_job_id uuid,
  p_motivo text,
  p_pedidos uuid[],
  p_desfazer boolean,
  p_ultima_errata_id uuid,
  p_plano jsonb
)
returns uuid
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_job       record;
  v_desde     timestamptz;
  v_ids       uuid[];
  v_esperados uuid[];
  v_erratas   uuid[];
  v_novas     uuid[];
  v_dev       uuid;
  v_id        uuid;
  v_de        uuid;
  v_junta     jsonb;
begin
  select id, tenant_id, data_abertura_financeiro
    into v_job
    from public.jobs
   where id = p_job_id
     for update;
  if not found or not public.save_job_visivel(p_job_id) then
    raise exception 'Job não encontrado.';
  end if;
  if not (public.is_tenant_admin(v_job.tenant_id) or public.is_tenant_financeiro(v_job.tenant_id)) then
    raise exception 'Só administrador ou financeiro pode devolver uma errata.';
  end if;

  perform 1 from public.saves_aprovacoes
    where job_id = p_job_id and situacao = 'aguardando' for update;
  select coalesce(array_agg(distinct x order by x), '{}') into v_ids from unnest(p_pedidos) x;
  select coalesce(array_agg(s.id order by s.id), '{}'),
         array_agg(distinct s.errata_id) filter (where s.errata_id is not null)
    into v_esperados, v_erratas
    from public.saves_aprovacoes s
   where s.job_id = p_job_id and s.situacao = 'aguardando' and s.momento = 'job_aberto';
  if v_ids is distinct from v_esperados then
    raise exception 'Os saves deste job mudaram enquanto o pop-up estava aberto. Recarregue a página.';
  end if;

  select max(a.registrado_em) into v_desde from public.jobs_aberturas a where a.job_id = p_job_id;
  v_desde := coalesce(v_desde, v_job.data_abertura_financeiro);

  -- As linhas que o save parcial criou voltam para a linha de onde saíram.
  select coalesce(array_agg(o.id order by o.ordem desc), '{}') into v_novas
    from public.saves_aprovacoes s
    join public.jobs_itens_orcado o on o.id = s.job_item_orcado_id
   where s.id = any (v_ids) and s.tipo = 'gera' and o.save_divisao is not null;

  if p_desfazer then
    for v_id in select unnest(v_novas) loop
      select (o.save_divisao->>'de')::uuid into v_de from public.jobs_itens_orcado o where o.id = v_id;
      -- A linha mudou numa errata feita DEPOIS da divisão: o "antes" dessa
      -- errata já é a linha dividida, e desfazer perderia a parte do save.
      if exists (
           select 1
             from public.jobs_erratas_itens i
             join public.jobs_erratas e on e.id = i.errata_id
             join public.saves_aprovacoes s on s.job_item_orcado_id = v_id and s.id = any (v_ids)
             join public.jobs_erratas es on es.id = s.errata_id
            where i.job_item_orcado_id = v_de
              and e.desfeita_em is null
              and (v_desde is null or e.created_at > v_desde)
              and e.created_at > es.created_at
              and not exists (select 1 from public.saves_aprovacoes x where x.errata_id = e.id)) then
        raise exception 'Uma linha dividida pelo save mudou depois numa errata: devolva com os números valendo.';
      end if;
    end loop;
  end if;

  perform set_config('app.save_fluxo', 'on', true);
  update public.saves_aprovacoes set situacao = 'retirado' where id = any (v_ids);
  for v_id in select unnest(v_ids) loop
    perform public.save_reverter_pedido(v_id);
  end loop;
  for v_id in select unnest(v_novas) loop
    -- Em duas etapas: num AND, a chamada poderia nem acontecer.
    v_junta := public.save_juntar_linha_job(v_id);
    if v_junta is null and p_desfazer then
      raise exception 'Uma linha dividida pelo save não pode voltar a ser uma só: devolva com os números valendo.';
    end if;
  end loop;
  perform set_config('app.save_fluxo', '', true);

  if not p_desfazer then
    return public.devolver_errata_do_job(p_job_id, p_motivo);
  end if;

  v_dev := public.desfazer_errata_do_job(p_job_id, p_motivo, p_ultima_errata_id, p_plano);

  -- A errata de save cancelada foi desfeita junto: sem isto ela sozinha
  -- seguraria o job na revisão, com os números de antes da devolução.
  if v_erratas is not null then
    update public.jobs_erratas
       set desfeita_em = now(), desfeita_por = auth.uid(), desfeita_na_devolucao_id = v_dev
     where id = any (v_erratas) and job_id = p_job_id and desfeita_em is null;
  end if;
  -- Sobrou só errata de save que já não aguarda nada: a revisão acabou.
  if not exists (
       select 1 from public.jobs_erratas e
        where e.job_id = p_job_id
          and e.desfeita_em is null
          and (v_desde is null or e.created_at > v_desde)
          and (not exists (select 1 from public.saves_aprovacoes s where s.errata_id = e.id)
               or exists (select 1 from public.saves_aprovacoes s
                           where s.errata_id = e.id and s.situacao = 'aguardando'))) then
    perform public.save_revisao(p_job_id, 'fechar');
  end if;
  return v_dev;
end;
$function$;

revoke all on function public.aprovar_saves_do_job(uuid, uuid[], jsonb) from public, anon;
grant execute on function public.aprovar_saves_do_job(uuid, uuid[], jsonb) to authenticated, service_role;
revoke all on function public.devolver_errata_e_saves(uuid, text, uuid[], boolean, uuid, jsonb) from public, anon;
grant execute on function public.devolver_errata_e_saves(uuid, text, uuid[], boolean, uuid, jsonb) to authenticated, service_role;
