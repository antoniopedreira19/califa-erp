-- Decisão 300: a planilha tradicional do serviço Mídia é a planilha MENSAL.
--
-- Por quê: uma GP não achava onde pôr outubro, novembro e dezembro num
-- orçamento de Mídia On na tradicional (P-0018/26-01). A tradicional era o
-- modelo nacional, sem meses. O Tiago pediu (07/12/2026), sem opção nova no
-- campo "Planilha": "a tradicional já funcione automaticamente com o modelo
-- mensal". Ela passa a ter meses, Total e faturamento por mês, como o Fee e o
-- Always On; continua com a regra da decisão 287 (tipos A, AR, B e D e o
-- planejado igual ao orçado, pelo gatilho `planejado_espelha_orcado`).
--
-- O que muda:
--   1. `modelo_efetivo_da_planilha`: 'tradicional' → 'mensal'. O trimestre
--      (`versoes_orcamento_meses_mesmo_trimestre`), os limites da versão e a
--      alteração da mídia já leem por ela.
--   2. `registrar_errata_do_job`: o mês novo pela errata (decisão 219) lia o
--      modelo da CATEGORIA; passa a ler o efetivo.
--   3. `trocar_planilha_da_midia`: as duas planilhas têm meses; a troca
--      refaz os meses do período nas duas.
--   4. `adotar_planilha_tradicional_da_midia` ("Cancelar aprovação" do
--      orçamento de Mídia de antes da escolha): a tradicional nasce com os
--      meses do período e as linhas no 1º mês. Se o período falta ou passa do
--      trimestre, o orçamento fica como está (nacional), como antes da 287.
--   5. Os orçamentos que já estão na tradicional (na produção, 5, nenhum
--      aprovado nem com job vivo) ganham os meses do período e as linhas no
--      1º mês — o mesmo que a troca para o mensal faz hoje
--      (`trocar_modelo_mensal_do_orcamento`). Os agrupamentos dos jobs deles
--      (o cancelado UNA-1001/26 e, no Sandbox, o TET-1010/26) seguem o mês do
--      agrupamento da versão. Só preenche o que está vazio (mes_id nulo).
--
-- Fica como está: o orçamento de Mídia de antes da 287 (planilha nula,
-- aprovado) continua nacional, pela categoria.

-- ---------------------------------------------------------------------------
-- 1. O modelo efetivo
-- ---------------------------------------------------------------------------
create or replace function public.modelo_efetivo_da_planilha(
  p_planilha_midia text,
  p_modelo_categoria categoria_modelo_planilha
)
returns categoria_modelo_planilha
language sql
immutable
set search_path to 'public', 'pg_temp'
as $function$
  select case p_planilha_midia
           when 'midia' then 'midia_off'::public.categoria_modelo_planilha
           -- Decisão 300: a tradicional da Mídia é a planilha mensal.
           when 'tradicional' then 'mensal'::public.categoria_modelo_planilha
           else p_modelo_categoria
         end
$function$;

-- ---------------------------------------------------------------------------
-- 2. O mês novo pela errata lê o modelo efetivo
-- ---------------------------------------------------------------------------
-- A função é longa e só uma linha muda: troca-se o trecho na definição de
-- hoje e ela é recriada (CREATE OR REPLACE mantém os GRANTs). Se o trecho
-- não estiver lá, a migration para.
do $$
declare
  d text;
  alvo constant text := 'select (c.modelo_planilha = ''mensal'')';
begin
  select pg_get_functiondef('public.registrar_errata_do_job(uuid, jsonb)'::regprocedure) into d;
  if position(alvo in d) = 0 then
    raise exception 'registrar_errata_do_job: o trecho do modelo mensal não foi encontrado.';
  end if;
  d := replace(
    d,
    alvo,
    'select (public.modelo_efetivo_da_planilha(o.planilha_midia, c.modelo_planilha) = ''mensal'')'
  );
  execute d;
end
$$;

-- ---------------------------------------------------------------------------
-- 3. A troca da planilha refaz os meses nas duas planilhas
-- ---------------------------------------------------------------------------
create or replace function public.trocar_planilha_da_midia(
  p_orcamento_id uuid,
  p_planilha text,
  p_meses date[]
)
returns void
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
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

  -- Decisão 4 do Tiago (287): só enquanto não houver versão aprovada nem job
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
  -- Decisão 300: a tradicional também é por mês.
  if coalesce(array_length(p_meses, 1), 0) = 0 then
    raise exception 'A planilha precisa dos meses do período.'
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

  -- A planilha nova vale antes dos meses: o gatilho do trimestre lê o
  -- modelo efetivo (o mensal fica num trimestre; a mídia, não).
  update orcamentos set planilha_midia = p_planilha where id = p_orcamento_id;

  for v in select id from versoes_orcamento where orcamento_id = p_orcamento_id loop
    delete from versoes_orcamento_itens where versao_orcamento_id = v.id;
    delete from versoes_orcamento_grupos where versao_orcamento_id = v.id;
    delete from versoes_orcamento_meses where versao_orcamento_id = v.id;
    for m in select distinct date_trunc('month', x)::date from unnest(p_meses) as x order by 1 loop
      insert into versoes_orcamento_meses (tenant_id, versao_orcamento_id, mes, created_by)
      values (v_tenant, v.id, m, auth.uid());
    end loop;
  end loop;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. A Mídia de antes da escolha adota a tradicional com os meses
-- ---------------------------------------------------------------------------
create or replace function public.adotar_planilha_tradicional_da_midia(p_orcamento_id uuid)
returns integer
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_planilha text;
  v_modelo text;
  v_servico uuid;
  v_tenant uuid;
  v_inicio date;
  v_fim date;
  v_linhas integer;
  v record;
  m date;
  v_id uuid;
  v_primeiro uuid;
begin
  select o.planilha_midia, c.modelo_planilha, o.servico_id, o.tenant_id,
         o.data_inicio_prevista, o.data_fim_prevista
    into v_planilha, v_modelo, v_servico, v_tenant, v_inicio, v_fim
    from orcamentos o
    join categorias_dominio c on c.id = o.categoria_id
   where o.id = p_orcamento_id
     for update of o;

  if not found or v_planilha is not null or v_modelo is distinct from 'nacional' then
    return null;
  end if;
  -- Só no serviço Mídia (o que tem a categoria da planilha de mídia).
  if not exists (
    select 1 from categorias_dominio c2
     where c2.servico_exclusivo_id = v_servico and c2.modelo_planilha = 'midia_off'
  ) then
    return null;
  end if;
  if exists (
    select 1 from versoes_orcamento
     where orcamento_id = p_orcamento_id and status = 'aprovada'
  ) then
    return null;
  end if;
  if exists (
    select 1 from jobs
     where orcamento_id = p_orcamento_id and status::text <> 'cancelado'
  ) then
    return null;
  end if;
  -- Decisão 300: a tradicional é mensal, e os meses nascem do período, que
  -- cabe num trimestre. Sem isso, o orçamento fica como está (nacional).
  if v_inicio is null or v_fim is null or v_fim < v_inicio
     or date_trunc('quarter', v_inicio) <> date_trunc('quarter', v_fim) then
    return null;
  end if;

  if exists (
    select 1
      from versoes_orcamento_itens i
      join versoes_orcamento v2 on v2.id = i.versao_orcamento_id
     where v2.orcamento_id = p_orcamento_id
       and i.tipo_custo::text not in ('A', 'AR', 'B', 'D')
  ) then
    raise exception 'Na planilha tradicional da mídia, o tipo é A · Direto, A · Repasse, B ou D. Troque o tipo das linhas antes.'
      using errcode = 'check_violation';
  end if;

  update orcamentos set planilha_midia = 'tradicional' where id = p_orcamento_id;

  -- Os meses do período em cada versão, e os agrupamentos no 1º mês (o
  -- mesmo que `trocar_modelo_mensal_do_orcamento` faz).
  for v in select id from versoes_orcamento where orcamento_id = p_orcamento_id loop
    if exists (select 1 from versoes_orcamento_meses where versao_orcamento_id = v.id) then
      continue;
    end if;
    v_primeiro := null;
    for m in
      select gs::date
        from generate_series(date_trunc('month', v_inicio), date_trunc('month', v_fim), interval '1 month') gs
    loop
      insert into versoes_orcamento_meses (tenant_id, versao_orcamento_id, mes, created_by)
      values (v_tenant, v.id, m, auth.uid())
      returning id into v_id;
      if v_primeiro is null then v_primeiro := v_id; end if;
    end loop;
    update versoes_orcamento_grupos set mes_id = v_primeiro
     where versao_orcamento_id = v.id and mes_id is null;
  end loop;

  -- O gatilho `planejado_espelha_orcado` (ramo da tradicional) copia o
  -- orçado para o planejado; a linha em save fica como está.
  update versoes_orcamento_itens i
     set valor_unitario_orcado = i.valor_unitario_orcado
    from versoes_orcamento v2
   where v2.id = i.versao_orcamento_id
     and v2.orcamento_id = p_orcamento_id
     and not i.em_save;
  get diagnostics v_linhas = row_count;
  return v_linhas;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Os orçamentos que já estão na tradicional ganham os meses
-- ---------------------------------------------------------------------------
do $$
declare
  o record;
  v record;
  m date;
  v_id uuid;
  v_primeiro uuid;
begin
  for o in
    select id, tenant_id, data_inicio_prevista as inicio, data_fim_prevista as fim
      from orcamentos
     where planilha_midia = 'tradicional'
       and data_inicio_prevista is not null
       and data_fim_prevista is not null
       and data_fim_prevista >= data_inicio_prevista
       and date_trunc('quarter', data_inicio_prevista) = date_trunc('quarter', data_fim_prevista)
  loop
    for v in select id from versoes_orcamento where orcamento_id = o.id loop
      if exists (select 1 from versoes_orcamento_meses where versao_orcamento_id = v.id) then
        continue;
      end if;
      v_primeiro := null;
      for m in
        select gs::date
          from generate_series(date_trunc('month', o.inicio), date_trunc('month', o.fim), interval '1 month') gs
      loop
        insert into versoes_orcamento_meses (tenant_id, versao_orcamento_id, mes)
        values (o.tenant_id, v.id, m)
        returning id into v_id;
        if v_primeiro is null then v_primeiro := v_id; end if;
      end loop;
      update versoes_orcamento_grupos set mes_id = v_primeiro
       where versao_orcamento_id = v.id and mes_id is null;
      -- O agrupamento do job segue o mês do agrupamento da versão.
      update jobs_grupos jg
         set mes_id = g.mes_id
        from versoes_orcamento_grupos g
       where g.id = jg.grupo_versao_id
         and g.versao_orcamento_id = v.id
         and jg.mes_id is null;
    end loop;
  end loop;
end
$$;
