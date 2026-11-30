-- Decisão 287, revisão de 30/11/2026: a troca da planilha apaga a cópia da
-- planilha do job cancelado.
--
-- A `20261130960002` fez a troca ignorar o job cancelado, mas ele ainda
-- guarda a cópia da planilha da versão: `jobs_itens_orcado` aponta para as
-- linhas (`item_versao_id`) e para os agrupamentos (`grupo_id`, obrigatório)
-- da versão, e `jobs_grupos` para os meses. Apagar os itens da versão
-- esbarrava nessas chaves, e a troca falhava ("a troca da planilha não foi
-- feita").
--
-- O Tiago autorizou (30/11/2026, "Pode seguir apagando a planilha do job
-- cancelado"): na troca, a cópia da planilha do job cancelado é apagada —
-- as linhas do job (e, em cascata, o realizado, BVs e consumos de save
-- delas) e os agrupamentos do job (em cascata com os da versão). O job fica,
-- com código, status e histórico.
--
-- Só chega aqui o job cancelado antes da abertura: o cancelado depois dela
-- deixa a versão aprovada, e a troca já recusa. Se mesmo assim alguma linha
-- do job cancelado tiver PP (emitida ou a emitir) ou custo do sócio, a troca
-- recusa com o código do job, em vez de apagar.
--
-- Na produção, hoje, só o UNA-1001/26 (1 linha) se encaixa; nada é apagado
-- por esta migration — só na troca, pela tela.

create or replace function public.trocar_planilha_da_midia(
  p_orcamento_id uuid,
  p_planilha text,
  p_meses date[]
)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_tenant uuid;
  v record;
  m date;
  v_com_pp text;
begin
  if p_planilha is null or p_planilha not in ('midia', 'tradicional') then
    raise exception 'Escolha a planilha de mídia ou a tradicional.'
      using errcode = 'check_violation';
  end if;

  select tenant_id into v_tenant from orcamentos where id = p_orcamento_id for update;
  if v_tenant is null then
    raise exception 'Orçamento não encontrado.' using errcode = 'no_data_found';
  end if;

  -- Decisão 4 do Tiago: só enquanto não houver versão aprovada nem job
  -- vivo; o job cancelado não conta (revisão de 30/11/2026).
  if exists (
    select 1 from jobs
     where orcamento_id = p_orcamento_id and status::text <> 'cancelado'
  ) then
    raise exception 'Este orçamento já tem job: a planilha não muda mais.'
      using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from versoes_orcamento
     where orcamento_id = p_orcamento_id and status = 'aprovada'
  ) then
    raise exception 'Com versão aprovada, a planilha não muda.'
      using errcode = 'check_violation';
  end if;
  if p_planilha = 'midia' and coalesce(array_length(p_meses, 1), 0) = 0 then
    raise exception 'A planilha de mídia precisa dos meses do período.'
      using errcode = 'check_violation';
  end if;

  -- O job cancelado com PP ou custo do sócio na planilha não perde a cópia.
  select string_agg(distinct j.codigo, ', ' order by j.codigo)
    into v_com_pp
    from jobs j
    join jobs_itens_realizado r on r.job_id = j.id
   where j.orcamento_id = p_orcamento_id
     and j.status::text = 'cancelado'
     and (exists (select 1 from pedidos_compra pc where pc.item_realizado_id = r.id)
          or exists (select 1 from pedidos_compra_a_emitir pe where pe.item_realizado_id = r.id)
          or exists (select 1 from jobs_custos_do_socio cs where cs.item_realizado_id = r.id));
  if v_com_pp is not null then
    raise exception 'O job cancelado % tem PP na planilha: a planilha não troca.', v_com_pp
      using errcode = 'check_violation';
  end if;

  -- A cópia da planilha do job cancelado (Tiago, 30/11/2026). As linhas
  -- levam em cascata o realizado, os BVs e os consumos de save delas; os
  -- agrupamentos do job saem em cascata com os da versão, logo abaixo.
  delete from jobs_itens_orcado
   where job_id in (
     select id from jobs
      where orcamento_id = p_orcamento_id and status::text = 'cancelado'
   );

  -- A planilha nova vale antes dos meses: o trigger do trimestre lê o
  -- modelo efetivo.
  update orcamentos set planilha_midia = p_planilha where id = p_orcamento_id;

  for v in select id from versoes_orcamento where orcamento_id = p_orcamento_id loop
    delete from versoes_orcamento_itens where versao_orcamento_id = v.id;
    delete from versoes_orcamento_grupos where versao_orcamento_id = v.id;
    delete from versoes_orcamento_meses where versao_orcamento_id = v.id;
    if p_planilha = 'midia' then
      for m in select distinct date_trunc('month', x)::date from unnest(p_meses) as x order by 1 loop
        insert into versoes_orcamento_meses (tenant_id, versao_orcamento_id, mes, created_by)
        values (v_tenant, v.id, m, auth.uid());
      end loop;
    end if;
  end loop;
end;
$$;

comment on function public.trocar_planilha_da_midia(uuid, text, date[]) is
  'Decisão 287: troca a planilha do orçamento de Mídia (de mídia ↔ tradicional). Só sem versão aprovada e sem job vivo. Apaga itens, agrupamentos e meses de todas as versões e a cópia da planilha do job cancelado (revisão de 30/11/2026; recusa se ela tiver PP); na de mídia, cria os meses do período.';

revoke all on function public.trocar_planilha_da_midia(uuid, text, date[]) from public, anon;
grant execute on function public.trocar_planilha_da_midia(uuid, text, date[]) to authenticated;
