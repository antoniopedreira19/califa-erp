-- Decisão 292: o Novo faturamento cobre vários jobs numa NF, o tomador não
-- informado e a nota de sócio sem rateio (Tiago, 30/11/2026, as cinco
-- recomendadas do protótipo "Novo com vários jobs").
--
-- 1. O mês e o previsto do mês do Novo faturamento passam para o ITEM
--    (`faturamento_itens.mes_referencia` e `previsto_do_mes`): uma nota pode
--    ter vários jobs, e o mesmo job mensal em dois meses (NF 63 da GoCrazy).
--    As notas antigas guardam o mês só na nota; quem lê usa
--    `coalesce(item, nota)`, então nada antigo precisa ser regravado.
-- 2. A nota do Novo pode levar, na mesma NF, o job que o GP enviou: esse item
--    vai pela parcela do envio, como no Faturar do envio. Cai a regra "uma
--    origem por nota" da 256. Por isso todo leitor do Novo passa a olhar só
--    os itens SEM parcela do envio (`fi.envio_parcela_id is null`); sem isso,
--    o job do envio de uma nota mista seria tratado como faturado pelo
--    financeiro (o envio do GP dele fecharia, por exemplo).
-- 3. `faturamentos.tomador_nao_informado`: a nota sai sem CNPJ do tomador e
--    sem a marca de exterior, como a prefeitura permite. Sem a marca, a RPC
--    preenchia o CNPJ vazio com o do envio ou do cadastro do cliente.
-- 4. A nota avulsa Sem job no 15.001 (Notas de sócio, decisão 231) sai sem
--    rateio de regional: a trava `exige_rateio_nota_avulsa` abre exceção
--    para esse subtipo, como já fazia para o save avulso.
--
-- Aditiva: duas colunas novas em `faturamento_itens`, uma em `faturamentos`,
-- travas novas que valem só para o que for gravado daqui em diante, e
-- funções/views reescritas. Nenhuma linha muda.
--
-- Os leitores grandes (as duas views e as funções em que só um trecho muda)
-- são trocados por trecho, no próprio banco: `pg_temp._trocar` confere que o
-- trecho aparece o número esperado de vezes e falha a migration se não.

-- ---------------------------------------------------------------------------
-- 1. Colunas e travas
-- ---------------------------------------------------------------------------
alter table public.faturamento_itens
  add column if not exists mes_referencia date,
  add column if not exists previsto_do_mes numeric(14,2);

comment on column public.faturamento_itens.mes_referencia is
  'Decisão 292: o mês que este item do Novo faturamento fatura (job mensal, Mídia Off). Nulo no item do envio do GP e no job que não fatura por mês; nas notas antigas o mês está em faturamentos.mes_novo_faturamento.';
comment on column public.faturamento_itens.previsto_do_mes is
  'Decisão 292: o previsto do mês no dia da nota, a régua que fecha o mês (job_faturamento_todo_enviado).';

alter table public.faturamento_itens
  add constraint chk_fat_item_mes_referencia check (
    (mes_referencia is null or (extract(day from mes_referencia) = 1 and envio_parcela_id is null))
    and ((mes_referencia is null) = (previsto_do_mes is null))
    and coalesce(previsto_do_mes, 0) >= 0
  );

alter table public.faturamentos
  add column if not exists tomador_nao_informado boolean not null default false;

comment on column public.faturamentos.tomador_nao_informado is
  'Decisão 292: a nota saiu com o tomador não informado (sem CNPJ e sem a marca de exterior), como a prefeitura permite.';

alter table public.faturamentos
  add constraint chk_faturamento_tomador_nao_informado check (
    not tomador_nao_informado or (cnpj_tomador is null and not tomador_exterior)
  );

-- ---------------------------------------------------------------------------
-- 2. Troca por trecho, conferida
-- ---------------------------------------------------------------------------
create or replace function pg_temp._trocar(p_texto text, p_alvo text, p_novo text, p_vezes int, p_rotulo text)
returns text
language plpgsql
as $$
declare
  v_achou int := (length(p_texto) - length(replace(p_texto, p_alvo, ''))) / greatest(length(p_alvo), 1);
begin
  if v_achou <> p_vezes then
    raise exception 'Trecho de % achado % vez(es), esperado %: %', p_rotulo, v_achou, p_vezes, left(p_alvo, 120);
  end if;
  return replace(p_texto, p_alvo, p_novo);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Leitores do Novo: só o item sem parcela do envio, com o mês do item
-- ---------------------------------------------------------------------------

-- 3.1 O job (ou o mês) está todo enviado: o Novo conta pelo item.
create or replace function public.job_faturamento_todo_enviado(p_job_id uuid, p_previsto numeric)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with novo as (
    select coalesce(fi.mes_referencia, f.mes_novo_faturamento) as mes,
           max(coalesce(fi.previsto_do_mes, f.previsto_do_mes)) as previsto_do_mes
      from public.faturamentos f
      join public.faturamento_itens fi on fi.faturamento_id = f.id
     where f.faturado_pelo_financeiro
       and f.status = 'emitido'
       and fi.origem_tipo in ('job', 'save')
       and fi.origem_id = p_job_id
       and fi.envio_parcela_id is null
     group by coalesce(fi.mes_referencia, f.mes_novo_faturamento)
  ),
  enviado as (
    select coalesce(sum(e.valor_faturado), 0)
           + coalesce((select sum(n.previsto_do_mes) from novo n where n.mes is not null), 0) as valor
      from public.jobs_envio_faturamento e
     where e.job_id = p_job_id
       and (e.mes is null
            or e.mes not in (select n.mes from novo n where n.mes is not null))
  )
  select coalesce(p_previsto, 0) > 0.004
     and (
       exists (select 1 from novo where mes is null)
       or ((select valor from enviado) > 0
           and (select valor from enviado) >= coalesce(p_previsto, 0) - 0.05)
     );
$function$;

-- 3.2 Os meses já faturados pelo financeiro (nulo = o job inteiro).
create or replace function public.novo_faturamento_do_job(p_job_id uuid)
 returns table(mes date)
 language sql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select distinct coalesce(fi.mes_referencia, f.mes_novo_faturamento)
    from public.faturamentos f
    join public.faturamento_itens fi on fi.faturamento_id = f.id
   where f.faturado_pelo_financeiro
     and f.status = 'emitido'
     and fi.origem_tipo in ('job', 'save')
     and fi.origem_id = p_job_id
     and fi.envio_parcela_id is null
     and f.tenant_id in (select public.current_tenant_ids());
$function$;

-- 3.3 a 3.7: os leitores em que muda um trecho só.
do $$
declare
  d text;
begin
  -- 3.3 A trava de escrita do envio do GP: fecha pelo item do Novo do job (e do mês).
  d := pg_get_functiondef('public.envio_faturamento_guarda_escrita_direta()'::regprocedure);
  d := pg_temp._trocar(d,
    '       and fi.origem_id = new.job_id
       and (f.mes_novo_faturamento is null or f.mes_novo_faturamento = new.mes)',
    '       and fi.origem_id = new.job_id
       and fi.envio_parcela_id is null
       and (coalesce(fi.mes_referencia, f.mes_novo_faturamento) is null
            or coalesce(fi.mes_referencia, f.mes_novo_faturamento) = new.mes)',
    1, 'envio_faturamento_guarda_escrita_direta');
  execute d;

  -- 3.4 A errata trava pelo item do Novo do job.
  d := pg_get_functiondef('public.gravar_parametros_da_errata'::regproc);
  d := pg_temp._trocar(d,
    '       and fi.origem_id = v_e.job_id
  ) then',
    '       and fi.origem_id = v_e.job_id
       and fi.envio_parcela_id is null
  ) then',
    1, 'gravar_parametros_da_errata');
  execute d;

  -- 3.5 O cancelamento do job trava pelo item do Novo do job.
  d := pg_get_functiondef('public.trava_do_cancelamento_do_job'::regproc);
  d := pg_temp._trocar(d,
    '       and fi.origem_id = p_job_id
  ) then',
    '       and fi.origem_id = p_job_id
       and fi.envio_parcela_id is null
  ) then',
    1, 'trava_do_cancelamento_do_job');
  execute d;

  -- 3.6 Cancelar a NF do Novo reabre só o envio dos jobs do Novo.
  d := pg_get_functiondef('public.cancelar_faturamento'::regproc);
  d := pg_temp._trocar(d,
    '         and fi.origem_id is not null',
    '         and fi.origem_id is not null
         and fi.envio_parcela_id is null',
    1, 'cancelar_faturamento');
  execute d;

  -- 3.7 O rateio job × save da nota do job inteiro: o mês é o do item.
  d := pg_get_functiondef('public.save_rateio_das_notas'::regproc);
  d := pg_temp._trocar(d,
    '       and f.mes_novo_faturamento is null',
    '       and coalesce(fi.mes_referencia, f.mes_novo_faturamento) is null',
    1, 'save_rateio_das_notas');
  execute d;
end;
$$;

-- 3.8 As duas views: o fluxo de caixa (o que o Novo cobriu sai da previsão
-- do job, por mês) e a rentabilidade (realizado, save e imposto da Mídia Off).
do $$
declare
  d text;
  opcoes text;
begin
  d := pg_get_viewdef('public.vw_fluxo_caixa'::regclass, true);
  d := pg_temp._trocar(d,
    'fn.mes_novo_faturamento AS mes,',
    'COALESCE(fin.mes_referencia, fn.mes_novo_faturamento) AS mes,',
    1, 'vw_fluxo_caixa (mês)');
  d := pg_temp._trocar(d,
    'WHERE fn.faturado_pelo_financeiro AND',
    'WHERE fn.faturado_pelo_financeiro AND fin.envio_parcela_id IS NULL AND',
    1, 'vw_fluxo_caixa (item do Novo)');
  d := pg_temp._trocar(d,
    'GROUP BY fin.origem_id, fn.mes_novo_faturamento) nc',
    'GROUP BY fin.origem_id, (COALESCE(fin.mes_referencia, fn.mes_novo_faturamento))) nc',
    1, 'vw_fluxo_caixa (agrupamento)');
  select coalesce(' with (' || array_to_string(c.reloptions, ', ') || ')', '') into opcoes
    from pg_class c where c.oid = 'public.vw_fluxo_caixa'::regclass;
  execute 'create or replace view public.vw_fluxo_caixa' || opcoes || ' as ' || d;

  d := pg_get_viewdef('public.vw_job_rentabilidade'::regclass, true);
  d := pg_temp._trocar(d,
    'WHERE fn.faturado_pelo_financeiro AND',
    'WHERE fn.faturado_pelo_financeiro AND fin.envio_parcela_id IS NULL AND',
    3, 'vw_job_rentabilidade (item do Novo)');
  d := pg_temp._trocar(d,
    'fn.mes_novo_faturamento IS NOT NULL',
    'COALESCE(fin.mes_referencia, fn.mes_novo_faturamento) IS NOT NULL',
    1, 'vw_job_rentabilidade (mês não nulo)');
  d := pg_temp._trocar(d,
    'fn.mes_novo_faturamento
',
    'COALESCE(fin.mes_referencia, fn.mes_novo_faturamento) AS mes_novo_faturamento
',
    1, 'vw_job_rentabilidade (mês)');
  select coalesce(' with (' || array_to_string(c.reloptions, ', ') || ')', '') into opcoes
    from pg_class c where c.oid = 'public.vw_job_rentabilidade'::regclass;
  execute 'create or replace view public.vw_job_rentabilidade' || opcoes || ' as ' || d;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. A nota de sócio sem rateio (decisão 231, D4)
-- ---------------------------------------------------------------------------
create or replace function public.exige_rateio_nota_avulsa()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_id uuid;
begin
  if tg_table_name = 'faturamentos' then
    if new.origem_tipo is distinct from 'avulso' then
      return null;
    end if;
    v_id := new.id;
  else
    v_id := old.faturamento_id;
  end if;

  -- Decisão 247: a nota do save avulso fica na regional do job que consumir.
  if exists (select 1 from public.saves_avulsos s where s.faturamento_id = v_id) then
    return null;
  end if;

  -- Decisão 292 (231, D4): a nota de sócio (15.001) é TD, sem rateio.
  if exists (
       select 1 from public.faturamentos f
        where f.id = v_id
          and public._eh_notas_de_socio(f.plano_conta_subtipo_id)
     ) then
    return null;
  end if;

  if exists (
       select 1 from public.faturamentos f
        where f.id = v_id and f.origem_tipo = 'avulso'
     )
     and not exists (
       select 1 from public.faturamentos_regionais r
        where r.faturamento_id = v_id
     ) then
    raise exception 'Toda nota avulsa precisa de rateio de regional. Informe ao menos uma regional.'
      using errcode = 'P0001';
  end if;

  return null;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. emitir_faturamento: vários jobs no Novo, a nota mista, o mês por item e
--    o tomador não informado
-- ---------------------------------------------------------------------------
create or replace function public.emitir_faturamento(payload jsonb)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_tenant_id      uuid := (payload->>'tenant_id')::uuid;
  v_empresa_id     uuid := (payload->>'empresa_id')::uuid;
  v_origem_tipo    faturamento_origem := (payload->>'origem_tipo')::faturamento_origem;
  v_origem_id      uuid := nullif(payload->>'origem_id', '')::uuid;
  v_cliente_id     uuid := nullif(payload->>'cliente_id', '')::uuid;
  v_fornecedor_id  uuid := nullif(payload->>'fornecedor_id', '')::uuid;
  v_valor_total    numeric(14,2) := (payload->>'valor_total')::numeric;
  v_tipo_id        uuid := nullif(payload->>'plano_conta_tipo_id', '')::uuid;
  v_subtipo_id     uuid := nullif(payload->>'plano_conta_subtipo_id', '')::uuid;
  v_emitido_por    uuid := (payload->>'emitido_por')::uuid;
  v_cnae           text := nullif(trim(payload->>'cnae'), '');
  v_faturamento_id uuid;
  v_parcelas       jsonb := payload->'parcelas';
  v_itens          jsonb := coalesce(payload->'itens', '[]'::jsonb);
  v_soma_parcelas  numeric(14,2) := 0;
  v_soma_itens     numeric(14,2) := 0;
  v_parcela        jsonb;
  v_item           jsonb;
  v_subtipo_tipo   uuid;
  v_par            jobs_envio_faturamento_parcelas%rowtype;
  v_ja             numeric(14,2);
  v_saldo          numeric(14,2);
  v_codigo         text;
  v_save_previsto  numeric(14,2);
  v_save_ja        numeric(14,2);
  -- 079: cliente de cada job coberto pela nota
  v_job_conferir   uuid;
  v_cliente_job    uuid;
  v_nome_cliente   text;
  v_nome_nota      text;
  -- fornecedor do BV coberto pela nota
  v_bv_fornecedor  uuid;
  v_nome_fornecedor text;
  -- 086: rateio de regional da nota avulsa
  v_rateio         jsonb := coalesce(payload->'rateio', '[]'::jsonb);
  v_rat            jsonb;
  v_soma_rateio    numeric(7,2) := 0;
  v_reg_empresa    uuid;
  v_reg_ativo      boolean;
  v_reg_nome       text;
  -- 123: o CNPJ para o qual a nota sai
  v_cnpjs          text[];
  v_cnpj_tomador   text;
  -- 184: CNPJ do formulário, exterior, job de referência, empresa do job
  v_cnpj_form      text := nullif(regexp_replace(coalesce(payload->>'cnpj_tomador', ''), '[^0-9]', '', 'g'), '');
  v_exterior       boolean := coalesce((payload->>'tomador_exterior')::boolean, false);
  -- 292: o tomador não informado (sem CNPJ e sem a marca de exterior)
  v_nao_informado  boolean := coalesce((payload->>'tomador_nao_informado')::boolean, false);
  v_job_ref        uuid := nullif(payload->>'job_referencia_id', '')::uuid;
  v_ref_codigo     text;
  v_ref_status     text;
  v_ref_empresa    uuid;
  v_ref_regional   uuid;
  v_ref_cliente    uuid;
  v_job_empresa    uuid;
  -- 130: recebimento antes da NF
  v_antes          recebimentos_antes_nf%rowtype;
  v_antes_ultimo   recebimentos_antes_nf%rowtype;
  v_antes_total    numeric(14,2) := 0;
  v_titulo1        titulos_receber%rowtype;
  -- 256: Novo faturamento, deduções, retenções previstas, CBS/IBS e os
  -- recebimentos do job associados à nota
  v_pelo_fin       boolean := coalesce((payload->>'faturado_pelo_financeiro')::boolean, false);
  v_mes_nota       date := nullif(payload->>'mes_referencia', '')::date;
  v_previsto_nota  numeric(14,2) := nullif(payload->>'previsto_do_mes', '')::numeric;
  v_deducoes       numeric(14,2) := coalesce(nullif(payload->>'valor_deducoes', '')::numeric, 0);
  v_retencoes      jsonb := coalesce(payload->'retencoes_previstas', '[]'::jsonb);
  v_ret            jsonb;
  v_aliq_cbs       numeric(7,4) := nullif(payload->>'aliquota_cbs', '')::numeric;
  v_valor_cbs      numeric(14,2) := nullif(payload->>'valor_cbs', '')::numeric;
  v_aliq_ibs       numeric(7,4) := nullif(payload->>'aliquota_ibs', '')::numeric;
  v_valor_ibs      numeric(14,2) := nullif(payload->>'valor_ibs', '')::numeric;
  v_associados     uuid[] := array[]::uuid[];
  v_qtd_assoc      integer;
  v_novo_codigo    text;
  v_novo_status    text;
  v_novo_previsto  numeric(14,2);
  -- 292: os jobs e meses do Novo nesta nota
  v_job_novo       uuid;
  v_mes_item       date;
  v_previsto_item  numeric(14,2);
  v_jobs_novo      uuid[] := array[]::uuid[];
  v_meses_nota     date[];
  v_mes_unico      date;
  v_previsto_unico numeric(14,2);
begin
  if not public.is_tenant_member(v_tenant_id) then
    raise exception 'Sem acesso a este tenant.';
  end if;

  -- Só administrador e financeiro emitem nota: a mesma regra da action
  -- `emitirFaturamento`. Sem isto, qualquer membro do tenant emitia
  -- chamando a RPC direto pela API.
  if not exists (
    select 1
      from public.tenant_members tm
      join public.profiles p on p.id = tm.user_id
     where tm.user_id = (select auth.uid())
       and tm.tenant_id = v_tenant_id
       and tm.status = 'ativo'
       and p.ativo = true
       and tm.role in ('administrador', 'financeiro')
  ) then
    raise exception 'Apenas administrador ou financeiro pode emitir nota fiscal.';
  end if;

  if v_cnae is null then
    raise exception 'Informe o CNAE a ser utilizado na nota.';
  end if;

  if jsonb_array_length(v_parcelas) < 1 then
    raise exception 'Faturamento precisa de pelo menos uma parcela.';
  end if;

  if v_tipo_id is not null or v_subtipo_id is not null then
    if v_tipo_id is null or v_subtipo_id is null then
      raise exception 'Informe tipo e subtipo juntos, ou nenhum dos dois.';
    end if;
    select tipo_id into v_subtipo_tipo
      from public.plano_contas_subtipos where id = v_subtipo_id;
    if not found then raise exception 'Subtipo não encontrado.'; end if;
    if v_subtipo_tipo <> v_tipo_id then
      raise exception 'Subtipo não pertence ao tipo escolhido.';
    end if;
  end if;

  if jsonb_array_length(v_itens) = 0 then
    if v_origem_tipo = 'avulso' then
      v_itens := jsonb_build_array(jsonb_build_object(
        'origem_tipo', 'avulso', 'origem_id', null,
        'envio_parcela_id', null, 'valor', v_valor_total));
    else
      v_itens := jsonb_build_array(jsonb_build_object(
        'origem_tipo', v_origem_tipo, 'origem_id', v_origem_id,
        'envio_parcela_id', null, 'valor', v_valor_total));
    end if;
  end if;

  -- BV só sai em nota própria, contra o fornecedor dele (017 §7): nunca na
  -- nota do cliente e nunca junto de outro item.
  if exists (select 1 from jsonb_array_elements(v_itens) i where i->>'origem_tipo' = 'bv') then
    if jsonb_array_length(v_itens) > 1 then
      raise exception 'BV tem o fornecedor como contraparte e precisa ser faturado individualmente.';
    end if;
    if v_origem_tipo <> 'bv' then
      raise exception 'BV não entra na nota do cliente: ele é faturado numa nota própria, contra o fornecedor.';
    end if;
  elsif v_origem_tipo = 'bv' then
    raise exception 'Nota de BV só cobre o próprio BV.';
  end if;

  -- 256: o Novo faturamento (o financeiro fatura o job sem o envio da
  -- produção), as deduções, as retenções previstas e os recebimentos do job.
  if jsonb_typeof(coalesce(payload->'recebidos_associados', '[]'::jsonb)) <> 'array' then
    raise exception 'Os recebimentos associados precisam ser uma lista.';
  end if;
  select coalesce(array_agg(distinct x::uuid), array[]::uuid[]) into v_associados
    from jsonb_array_elements_text(coalesce(payload->'recebidos_associados', '[]'::jsonb)) x;

  if v_mes_nota is not null and (v_previsto_nota is null or v_previsto_nota < 0) then
    raise exception 'Informe o previsto do mês do Novo faturamento.';
  end if;

  if v_pelo_fin then
    if v_origem_tipo <> 'job' then
      raise exception 'O Novo faturamento é uma nota de job.';
    end if;
    if exists (
      select 1 from jsonb_array_elements(v_itens) i
       where i->>'origem_tipo' not in ('job', 'save')
          or nullif(i->>'origem_id', '') is null
    ) then
      raise exception 'O Novo faturamento cobre jobs, sem item avulso.';
    end if;
    -- 292: o item do envio (com parcela) não leva mês: o mês é o do envio.
    if exists (
      select 1 from jsonb_array_elements(v_itens) i
       where nullif(i->>'envio_parcela_id', '') is not null
         and nullif(i->>'mes_referencia', '') is not null
    ) then
      raise exception 'O item do envio do GP não leva mês: o mês é o do envio.';
    end if;

    -- 292: os jobs do Novo (os itens sem parcela do envio). Ao menos um.
    select coalesce(array_agg(distinct (i->>'origem_id')::uuid), array[]::uuid[]) into v_jobs_novo
      from jsonb_array_elements(v_itens) i
     where nullif(i->>'envio_parcela_id', '') is null;
    if cardinality(v_jobs_novo) = 0 then
      raise exception 'O Novo faturamento cobre ao menos um job sem envio do GP esperando nota.';
    end if;

    foreach v_job_novo in array v_jobs_novo
    loop
      select j.codigo, j.status::text into v_novo_codigo, v_novo_status
        from public.jobs j
       where j.id = v_job_novo
         and j.tenant_id = v_tenant_id
         for update;
      if not found then
        raise exception 'Job desta nota não encontrado.';
      end if;
      if v_novo_status not in ('aberto', 'em_producao', 'encerrado', 'finalizado') then
        raise exception 'O % não está aberto nem encerrado: o Novo faturamento não sai.', v_novo_codigo;
      end if;
    end loop;

    -- 292: cada item do Novo com o mês dele (o do item, ou o da nota, como
    -- antes) e o previsto do mês; e o envio do GP esperando nota trava o
    -- item do Novo do mesmo job (no mensal, do mesmo mês).
    for v_item in
      select * from jsonb_array_elements(v_itens) i where nullif(i->>'envio_parcela_id', '') is null
    loop
      v_job_novo := (v_item->>'origem_id')::uuid;
      v_mes_item := coalesce(nullif(v_item->>'mes_referencia', '')::date, v_mes_nota);
      v_previsto_item := case
        when nullif(v_item->>'mes_referencia', '') is not null then nullif(v_item->>'previsto_do_mes', '')::numeric
        else v_previsto_nota
      end;
      if v_mes_item is not null then
        if extract(day from v_mes_item) <> 1 then
          raise exception 'O mês do Novo faturamento começa no dia 1.';
        end if;
        if v_previsto_item is null or v_previsto_item < 0 then
          raise exception 'Informe o previsto do mês do Novo faturamento.';
        end if;
      end if;
      if exists (
        select 1 from public.vw_faturamento_pendente v
         where v.origem_tipo = 'job'
           and v.job_id = v_job_novo
           and v.saldo > 0.004
           and (v_mes_item is null or v.mes_referencia = v_mes_item)
      ) then
        select codigo into v_codigo from public.jobs where id = v_job_novo;
        raise exception 'O GP enviou o % para faturamento e a nota ainda não saiu: fature pelo envio.', v_codigo;
      end if;
    end loop;

    -- O mesmo job e mês não se repete na nota (no job sem mês, uma linha só).
    if exists (
      select 1
        from jsonb_array_elements(v_itens) i
       where nullif(i->>'envio_parcela_id', '') is null
         and i->>'origem_tipo' = 'job'
       group by i->>'origem_id', coalesce(nullif(i->>'mes_referencia', '')::date, v_mes_nota)
      having count(*) > 1
    ) then
      raise exception 'O mesmo job (e mês) aparece duas vezes nesta nota.';
    end if;
  else
    if v_mes_nota is not null or exists (
      select 1 from jsonb_array_elements(v_itens) i where nullif(i->>'mes_referencia', '') is not null
    ) then
      raise exception 'Só o Novo faturamento leva o mês.';
    end if;
    v_previsto_nota := null;
    if exists (
      select 1 from jsonb_array_elements(v_itens) i
       where i->>'origem_tipo' in ('job', 'save')
         and nullif(i->>'envio_parcela_id', '') is null
    ) then
      raise exception 'A nota de job sai pelo envio da produção ou pelo Novo faturamento.';
    end if;
  end if;

  -- As deduções (o repasse) saem só da base do ISS (Tiago, 15/11/2026).
  if v_deducoes < 0 or v_deducoes > v_valor_total + 0.004 then
    raise exception 'As deduções vão de zero ao valor total da nota.';
  end if;
  if coalesce(v_valor_cbs, 0) < 0 or coalesce(v_valor_ibs, 0) < 0
     or coalesce(v_aliq_cbs, 0) < 0 or coalesce(v_aliq_ibs, 0) < 0 then
    raise exception 'CBS e IBS não podem ser negativos.';
  end if;

  if jsonb_typeof(v_retencoes) <> 'array' then
    raise exception 'As retenções previstas precisam ser uma lista.';
  end if;
  for v_ret in select * from jsonb_array_elements(v_retencoes)
  loop
    if coalesce(v_ret->>'imposto', '') not in ('ISS', 'PIS', 'COFINS', 'CSLL', 'IRRF') then
      raise exception 'Retenção prevista de imposto desconhecido.';
    end if;
    if nullif(v_ret->>'aliquota', '') is null
       or (v_ret->>'aliquota')::numeric <= 0
       or (v_ret->>'aliquota')::numeric >= 100 then
      raise exception 'A alíquota retida de % vai de 0,01 a 99,99%%.', v_ret->>'imposto';
    end if;
  end loop;
  if (select count(distinct r->>'imposto') from jsonb_array_elements(v_retencoes) r)
     <> jsonb_array_length(v_retencoes) then
    raise exception 'Cada imposto aparece uma vez nas retenções previstas.';
  end if;
  -- Guarda só o imposto e a alíquota: o valor se refaz (ISS sobre a base,
  -- os federais sobre o total), como na baixa.
  select coalesce(jsonb_agg(jsonb_build_object('imposto', r->>'imposto', 'aliquota', (r->>'aliquota')::numeric)
                  order by r->>'imposto'), '[]'::jsonb)
    into v_retencoes
    from jsonb_array_elements(v_retencoes) r;

  -- 086: a nota avulsa leva rateio de regional; a de job ou de BV fica na
  -- regional do job. As regionais precisam ser da empresa emissora.
  if jsonb_typeof(v_rateio) <> 'array' then
    raise exception 'O rateio de regional precisa ser uma lista.';
  end if;

  if jsonb_array_length(v_rateio) > 0 then
    if v_origem_tipo <> 'avulso' then
      raise exception 'Só a nota avulsa leva rateio de regional: a nota de job ou de BV fica na regional do job.';
    end if;
    -- 292 (231, D4): a nota de sócio é TD, sem rateio.
    if public._eh_notas_de_socio(v_subtipo_id) then
      raise exception 'A nota de sócio (15.001) não leva rateio de regional: a regional é TD.';
    end if;

    for v_rat in select * from jsonb_array_elements(v_rateio)
    loop
      if nullif(v_rat->>'regional_id', '') is null then
        raise exception 'Selecione a regional de cada linha do rateio.';
      end if;
      if nullif(v_rat->>'percentual', '') is null
         or (v_rat->>'percentual')::numeric <= 0
         or (v_rat->>'percentual')::numeric > 100 then
        raise exception 'Cada regional do rateio precisa de um percentual entre 0,01 e 100.';
      end if;

      select r.empresa_id, r.ativo, r.nome
        into v_reg_empresa, v_reg_ativo, v_reg_nome
        from public.regionais r
       where r.id = (v_rat->>'regional_id')::uuid
         and r.tenant_id = v_tenant_id;
      if not found then
        raise exception 'Regional do rateio não encontrada.';
      end if;
      if v_reg_empresa is distinct from v_empresa_id then
        raise exception 'A regional % não é da empresa emissora da nota.', v_reg_nome;
      end if;
      if not v_reg_ativo then
        raise exception 'A regional % está inativa.', v_reg_nome;
      end if;

      v_soma_rateio := v_soma_rateio + (v_rat->>'percentual')::numeric;
    end loop;

    if (select count(distinct x->>'regional_id') from jsonb_array_elements(v_rateio) x)
       <> jsonb_array_length(v_rateio) then
      raise exception 'Cada regional só pode aparecer uma vez no rateio.';
    end if;

    if abs(v_soma_rateio - 100) >= 0.01 then
      raise exception 'O rateio de regional da nota soma %; precisa somar 100%%.',
        replace(to_char(v_soma_rateio, 'FM990.00'), '.', ',') || '%';
    end if;
  end if;

  -- 184: a nota avulsa referente a um job sai na empresa (gerencial), para
  -- o cliente e 100% na regional do job.
  if v_job_ref is not null then
    if v_origem_tipo <> 'avulso' then
      raise exception 'Só a nota avulsa leva job de referência: a de job já é do job.';
    end if;
    select j.codigo, j.status::text, j.empresa_id, j.regional_id, j.cliente_id
      into v_ref_codigo, v_ref_status, v_ref_empresa, v_ref_regional, v_ref_cliente
      from public.jobs j
      join public.projetos p on p.id = j.projeto_id
     where j.id = v_job_ref
       and j.tenant_id = v_tenant_id;
    if not found then
      raise exception 'Job de referência não encontrado.';
    end if;
    if v_ref_status not in ('aberto', 'em_producao', 'encerrado', 'finalizado') then
      raise exception 'O job % não está aberto nem encerrado: a nota não pode se referir a ele.', v_ref_codigo;
    end if;
    if v_ref_empresa is distinct from v_empresa_id then
      raise exception 'A nota referente ao % sai na empresa (gerencial) do job.', v_ref_codigo;
    end if;
    if v_ref_cliente is distinct from v_cliente_id then
      raise exception 'A nota referente ao % sai para o cliente do job.', v_ref_codigo;
    end if;
    if v_ref_regional is null then
      raise exception 'O job % não tem regional: escolha \"Sem job\" e faça o rateio.', v_ref_codigo;
    end if;
    if jsonb_array_length(v_rateio) <> 1
       or (v_rateio->0->>'regional_id')::uuid is distinct from v_ref_regional
       or abs((v_rateio->0->>'percentual')::numeric - 100) >= 0.01 then
      raise exception 'A nota referente ao % fica 100%% na regional do job.', v_ref_codigo;
    end if;
  end if;

  for v_parcela in select * from jsonb_array_elements(v_parcelas)
  loop
    v_soma_parcelas := v_soma_parcelas + (v_parcela->>'valor')::numeric;
  end loop;

  if abs(v_soma_parcelas - v_valor_total) > 0.01 then
    raise exception 'Soma das parcelas (R$ %) não bate com valor total (R$ %).',
      v_soma_parcelas, v_valor_total;
  end if;

  for v_item in select * from jsonb_array_elements(v_itens)
  loop
    v_soma_itens := v_soma_itens + (v_item->>'valor')::numeric;
  end loop;

  if abs(v_soma_itens - v_valor_total) > 0.01 then
    raise exception 'Soma dos jobs desta NF (R$ %) não bate com o valor total (R$ %).',
      v_soma_itens, v_valor_total;
  end if;

  for v_item in select * from jsonb_array_elements(v_itens)
  loop
    -- 079: nota só cobre jobs de um mesmo cliente (017 §7). Conferido pelo
    -- job do item e pelo job da parcela — a RPC não exige que sejam o mesmo.
    -- 184: e sai na empresa (gerencial) do job.
    if (v_item->>'origem_tipo') in ('job', 'save') then
      foreach v_job_conferir in array array_remove(array[
        nullif(v_item->>'origem_id', '')::uuid,
        (select par.job_id
           from public.jobs_envio_faturamento_parcelas par
          where par.id = nullif(v_item->>'envio_parcela_id', '')::uuid)
      ], null)
      loop
        select j.codigo, j.cliente_id, coalesce(c.nome_fantasia, c.razao_social), j.empresa_id
          into v_codigo, v_cliente_job, v_nome_cliente, v_job_empresa
          from public.jobs j
          join public.projetos p on p.id = j.projeto_id
          join public.clientes c on c.id = j.cliente_id
         where j.id = v_job_conferir
           and j.tenant_id = v_tenant_id;
        if not found then
          raise exception 'Job desta nota não encontrado.';
        end if;
        if v_cliente_job is distinct from v_cliente_id then
          select coalesce(nome_fantasia, razao_social) into v_nome_nota
            from public.clientes where id = v_cliente_id;
          raise exception
            'Uma nota fiscal cobre apenas jobs de um mesmo cliente: % é do cliente %, e a nota é do cliente %.',
            coalesce(v_codigo, 'o job'), v_nome_cliente, coalesce(v_nome_nota, '(sem cliente)');
        end if;
        if v_job_empresa is distinct from v_empresa_id then
          raise exception 'A nota de % sai na empresa (gerencial) do job.', coalesce(v_codigo, 'job');
        end if;
      end loop;
    end if;

    if nullif(v_item->>'envio_parcela_id', '') is not null then
      select * into v_par
        from public.jobs_envio_faturamento_parcelas
       where id = (v_item->>'envio_parcela_id')::uuid;
      if not found then
        raise exception 'Parcela de faturamento não encontrada.';
      end if;
      if v_par.tenant_id <> v_tenant_id then
        raise exception 'Parcela de faturamento de outro tenant.';
      end if;

      select coalesce(sum(fi.valor), 0)::numeric(14,2) into v_ja
        from public.faturamento_itens fi
        join public.faturamentos f on f.id = fi.faturamento_id
       where fi.envio_parcela_id = v_par.id
         and f.status = 'emitido';

      v_saldo := v_par.valor + public._variacao_cambial_da_parcela(v_par.id) - v_ja;
      if (v_item->>'valor')::numeric > v_saldo + 0.01 then
        select codigo into v_codigo from public.jobs where id = v_par.job_id;
        raise exception
          '% (parcela %): o valor a faturar (R$ %) não pode ser maior que o saldo a faturar (R$ %).',
          coalesce(v_codigo, 'Job'), v_par.ordem,
          (v_item->>'valor')::numeric, v_saldo;
      end if;
    end if;

    if (v_item->>'origem_tipo') = 'save' then
      -- 256: no Novo faturamento o save vem sem parcela de envio, de um job da
      -- nota. 292: de qualquer job do Novo desta nota.
      if nullif(v_item->>'envio_parcela_id', '') is null then
        if not v_pelo_fin or not ((v_item->>'origem_id')::uuid = any(v_jobs_novo)) then
          raise exception 'O saldo em save só pode ser faturado na nota do job que o gerou.';
        end if;
      elsif v_par.job_id is distinct from (v_item->>'origem_id')::uuid then
        raise exception 'O saldo em save só pode ser faturado na nota do job que o gerou.';
      end if;

      select coalesce(faturamento_save_previsto, 0)::numeric(14,2) into v_save_previsto
        from public.jobs where id = (v_item->>'origem_id')::uuid;

      select coalesce(sum(fi.valor), 0)::numeric(14,2) into v_save_ja
        from public.faturamento_itens fi
        join public.faturamentos f on f.id = fi.faturamento_id
       where fi.origem_tipo = 'save'
         and fi.origem_id = (v_item->>'origem_id')::uuid
         and f.status = 'emitido';

      if v_save_ja + (v_item->>'valor')::numeric > v_save_previsto + 0.01 then
        select codigo into v_codigo from public.jobs where id = (v_item->>'origem_id')::uuid;
        raise exception
          '% gerou R$ % de saldo em save e R$ % já saiu em nota: não cabe faturar mais R$ %.',
          coalesce(v_codigo, 'O job'), v_save_previsto, v_save_ja, (v_item->>'valor')::numeric;
      end if;
    end if;

    if (v_item->>'origem_tipo') = 'bv' then
      -- O BV precisa ser do tenant e do fornecedor da nota.
      select b.fornecedor_id, f.nome
        into v_bv_fornecedor, v_nome_fornecedor
        from public.itens_bv b
        left join public.fornecedores f on f.id = b.fornecedor_id
       where b.id = nullif(v_item->>'origem_id', '')::uuid
         and b.tenant_id = v_tenant_id;
      if not found then
        raise exception 'BV desta nota não encontrado.';
      end if;
      if v_bv_fornecedor is distinct from v_fornecedor_id then
        raise exception 'Este BV é do fornecedor %, e a nota é de outro fornecedor.',
          coalesce(v_nome_fornecedor, '(sem fornecedor)');
      end if;

      -- 184: a nota do BV sai na empresa (gerencial) do job do BV.
      select jj.codigo, jj.empresa_id
        into v_codigo, v_job_empresa
        from public.itens_bv b
        join public.jobs_itens_orcado jio on jio.id = b.job_item_orcado_id
        join public.jobs jj on jj.id = jio.job_id
       where b.id = nullif(v_item->>'origem_id', '')::uuid;
      if found and v_job_empresa is distinct from v_empresa_id then
        raise exception 'A nota do BV de % sai na empresa (gerencial) do job.', coalesce(v_codigo, 'job');
      end if;

      if exists (
        select 1 from public.faturamento_itens fi
          join public.faturamentos f on f.id = fi.faturamento_id
         where fi.origem_tipo = 'bv'
           and fi.origem_id = (v_item->>'origem_id')::uuid
           and f.status = 'emitido'
      ) then
        raise exception 'Este BV já foi faturado.';
      end if;
    end if;
  end loop;

  -- 123: uma nota sai para um CNPJ só (D4): as notas do envio que ela
  -- cobre não podem ter CNPJs diferentes. 184: a nota do envio sem CNPJ
  -- (exterior) fica fora da comparação.
  select array_agg(distinct n.cnpj order by n.cnpj) filter (where n.cnpj is not null) into v_cnpjs
    from jsonb_array_elements(v_itens) i
    join public.jobs_envio_faturamento_parcelas par
      on par.id = nullif(i->>'envio_parcela_id', '')::uuid
    join public.jobs_envio_faturamento_notas n on n.id = par.nota_id;

  if coalesce(array_length(v_cnpjs, 1), 0) > 1 then
    raise exception
      'Uma nota fiscal sai para um CNPJ só: os jobs desta nota foram enviados para os CNPJs %.',
      (select string_agg(
                regexp_replace(c, '^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$', '\1.\2.\3/\4-\5'),
                ', ')
         from unnest(v_cnpjs) c);
  end if;

  -- 184: o CNPJ do tomador é o do formulário; "exterior" sai sem CNPJ; o
  -- BV (contraparte fornecedor) continua sem. Sem o campo no payload (app
  -- antigo), vale a regra da 123: o do envio, senão o do cadastro.
  -- 292: "não informado" sai sem CNPJ e sem a marca de exterior.
  if v_nao_informado and v_exterior then
    raise exception 'Escolha só uma: tomador no exterior ou tomador não informado.';
  end if;
  if v_origem_tipo = 'bv' then
    v_cnpj_tomador := null;
    v_exterior := false;
    v_nao_informado := false;
  elsif v_exterior or v_nao_informado then
    v_cnpj_tomador := null;
  elsif v_cnpj_form is not null then
    if v_cnpj_form !~ '^[0-9]{14}$' then
      raise exception 'O CNPJ do tomador precisa ter 14 números.';
    end if;
    v_cnpj_tomador := v_cnpj_form;
  elsif coalesce(array_length(v_cnpjs, 1), 0) = 1 then
    v_cnpj_tomador := v_cnpjs[1];
  elsif v_cliente_id is not null then
    select nullif(regexp_replace(coalesce(c.cnpj, ''), '[^0-9]', '', 'g'), '')
      into v_cnpj_tomador
      from public.clientes c
     where c.id = v_cliente_id;
    if v_cnpj_tomador !~ '^[0-9]{14}$' then
      v_cnpj_tomador := null;
    end if;
  end if;

  -- 292: a nota guarda o mês (e o previsto) quando o Novo dela é de um mês
  -- e um job só, como antes; com vários, o mês fica em cada item.
  if v_pelo_fin then
    select array_agg(distinct coalesce(nullif(i->>'mes_referencia', '')::date, v_mes_nota))
      into v_meses_nota
      from jsonb_array_elements(v_itens) i
     where nullif(i->>'envio_parcela_id', '') is null;
    if cardinality(v_jobs_novo) = 1 and cardinality(v_meses_nota) = 1 then
      v_mes_unico := v_meses_nota[1];
      if v_mes_unico is not null then
        select coalesce(nullif(i->>'previsto_do_mes', '')::numeric, v_previsto_nota)
          into v_previsto_unico
          from jsonb_array_elements(v_itens) i
         where nullif(i->>'envio_parcela_id', '') is null
         limit 1;
      end if;
    end if;
  end if;

  insert into public.faturamentos (
    tenant_id, empresa_id, origem_tipo, origem_id,
    cliente_id, fornecedor_id,
    numero_nf, serie, data_emissao, valor_total, descricao, cnae,
    anexo_nf_path, plano_conta_tipo_id, plano_conta_subtipo_id,
    emitido_por, cnpj_tomador, tomador_exterior, tomador_nao_informado, job_referencia_id,
    faturado_pelo_financeiro, mes_novo_faturamento, previsto_do_mes, valor_deducoes,
    retencoes_previstas, aliquota_cbs, valor_cbs, aliquota_ibs, valor_ibs
  ) values (
    v_tenant_id, v_empresa_id, v_origem_tipo, v_origem_id,
    v_cliente_id, v_fornecedor_id,
    payload->>'numero_nf', coalesce(nullif(payload->>'serie', ''), '1'),
    (payload->>'data_emissao')::date, v_valor_total, payload->>'descricao', v_cnae,
    payload->>'anexo_nf_path', v_tipo_id, v_subtipo_id,
    v_emitido_por, v_cnpj_tomador, v_exterior, v_nao_informado, v_job_ref,
    v_pelo_fin, v_mes_unico, case when v_mes_unico is not null then v_previsto_unico end, round(v_deducoes, 2),
    v_retencoes, v_aliq_cbs, v_valor_cbs, v_aliq_ibs, v_valor_ibs
  )
  returning id into v_faturamento_id;

  -- 086: o rateio nasce na mesma transação da nota.
  insert into public.faturamentos_regionais (tenant_id, faturamento_id, regional_id, percentual)
  select v_tenant_id, v_faturamento_id, (x->>'regional_id')::uuid, (x->>'percentual')::numeric
    from jsonb_array_elements(v_rateio) x;

  for v_item in select * from jsonb_array_elements(v_itens)
  loop
    -- 292: o item do Novo guarda o mês e o previsto do mês dele.
    if v_pelo_fin and nullif(v_item->>'envio_parcela_id', '') is null then
      v_mes_item := coalesce(nullif(v_item->>'mes_referencia', '')::date, v_mes_nota);
      v_previsto_item := case
        when v_mes_item is null then null
        when nullif(v_item->>'mes_referencia', '') is not null then nullif(v_item->>'previsto_do_mes', '')::numeric
        else v_previsto_nota
      end;
    else
      v_mes_item := null;
      v_previsto_item := null;
    end if;
    -- 276: a chave e o nome do job da planilha (a NF presa a ele, ou a origem da carga).
    insert into public.faturamento_itens (
      tenant_id, faturamento_id, origem_tipo, origem_id,
      envio_parcela_id, valor, job_planilha_chave, job_planilha_nome,
      mes_referencia, previsto_do_mes
    ) values (
      v_tenant_id, v_faturamento_id,
      (v_item->>'origem_tipo')::faturamento_origem,
      nullif(v_item->>'origem_id', '')::uuid,
      nullif(v_item->>'envio_parcela_id', '')::uuid,
      (v_item->>'valor')::numeric,
      nullif(trim(v_item->>'job_planilha_chave'), ''),
      nullif(trim(v_item->>'job_planilha_nome'), ''),
      v_mes_item, v_previsto_item
    );
  end loop;

  for v_parcela in select * from jsonb_array_elements(v_parcelas)
  loop
    insert into public.titulos_receber (
      tenant_id, empresa_id, faturamento_id,
      numero_parcela, valor, data_vencimento,
      data_previsao_recebimento, data_previsao_recebimento_primeira
    ) values (
      v_tenant_id, v_empresa_id, v_faturamento_id,
      (v_parcela->>'numero')::smallint,
      (v_parcela->>'valor')::numeric,
      (v_parcela->>'data_vencimento')::date,
      (v_parcela->>'data_vencimento')::date,
      (v_parcela->>'data_vencimento')::date
    );
  end loop;


  -- 130: o recebimento antes da NF das notas do envio (ou do BV) que esta
  -- nota cobre vira a parcela 1, já paga. Os lançamentos dele passam a ser
  -- as baixas dela, na empresa da nota; nada entra de novo na conta.
  select coalesce(sum(r.valor), 0)::numeric(14,2) into v_antes_total
    from public.recebimentos_antes_nf r
   where r.tenant_id = v_tenant_id
     and r.status = 'aguardando'
     and (
       r.envio_nota_id in (
         select par.nota_id
           from jsonb_array_elements(v_itens) i
           join public.jobs_envio_faturamento_parcelas par
             on par.id = nullif(i->>'envio_parcela_id', '')::uuid)
       or r.item_bv_id in (
         select nullif(i->>'origem_id', '')::uuid
           from jsonb_array_elements(v_itens) i
          where i->>'origem_tipo' = 'bv')
       or (r.id = any(v_associados)
           and r.envio_nota_id is null
           and r.item_bv_id is null
           and r.job_id in (
             select nullif(i->>'origem_id', '')::uuid
               from jsonb_array_elements(v_itens) i
              where i->>'origem_tipo' in ('job', 'save')))
     );

  -- 256: cada recebimento associado é do job da nota e ainda espera nota.
  if cardinality(v_associados) > 0 then
    select count(*) into v_qtd_assoc
      from public.recebimentos_antes_nf r
     where r.id = any(v_associados)
       and r.tenant_id = v_tenant_id
       and r.status = 'aguardando'
       and r.envio_nota_id is null
       and r.item_bv_id is null
       and r.job_id in (
         select nullif(i->>'origem_id', '')::uuid
           from jsonb_array_elements(v_itens) i
          where i->>'origem_tipo' in ('job', 'save'));
    if v_qtd_assoc <> cardinality(v_associados) then
      raise exception 'Um recebimento associado não é do job desta nota ou já entrou em outra nota.';
    end if;
  end if;

  if v_antes_total > 0 then
    if v_antes_total > v_valor_total + 0.004 then
      raise exception 'O recebido antes da NF (R$ %) passa do valor desta nota (R$ %).',
        translate(to_char(v_antes_total, 'FM999,999,990.00'), ',.', '.,'),
        translate(to_char(v_valor_total, 'FM999,999,990.00'), ',.', '.,');
    end if;

    select * into v_titulo1
      from public.titulos_receber
     where faturamento_id = v_faturamento_id and numero_parcela = 1;
    if not found or abs(v_titulo1.valor - v_antes_total) > 0.004 then
      raise exception 'A parcela 1 desta nota precisa ser o que foi recebido antes da NF (R$ %).',
        translate(to_char(v_antes_total, 'FM999,999,990.00'), ',.', '.,');
    end if;

    for v_antes in
      select r.*
        from public.recebimentos_antes_nf r
       where r.tenant_id = v_tenant_id
         and r.status = 'aguardando'
         and (
           r.envio_nota_id in (
             select par.nota_id
               from jsonb_array_elements(v_itens) i
               join public.jobs_envio_faturamento_parcelas par
                 on par.id = nullif(i->>'envio_parcela_id', '')::uuid)
           or r.item_bv_id in (
             select nullif(i->>'origem_id', '')::uuid
               from jsonb_array_elements(v_itens) i
              where i->>'origem_tipo' = 'bv')
           or (r.id = any(v_associados)
               and r.envio_nota_id is null
               and r.item_bv_id is null
               and r.job_id in (
                 select nullif(i->>'origem_id', '')::uuid
                   from jsonb_array_elements(v_itens) i
                  where i->>'origem_tipo' in ('job', 'save')))
         )
       order by r.data, r.created_at
         for update
    loop
      update public.lancamentos_financeiros
         set origem = 'titulo_baixa',
             titulo_receber_id = v_titulo1.id,
             empresa_id = v_empresa_id
       where id = v_antes.lancamento_id;

      update public.recebimentos_antes_nf
         set status = 'aplicado',
             faturamento_id = v_faturamento_id,
             titulo_receber_id = v_titulo1.id,
             aplicado_em = now()
       where id = v_antes.id;

      v_antes_ultimo := v_antes;
    end loop;

    update public.titulos_receber
       set status = 'pago',
           pago_em = v_antes_ultimo.data,
           pago_por = (select auth.uid()),
           conta_bancaria_recebimento_id = v_antes_ultimo.conta_bancaria_id,
           lancamento_id = v_antes_ultimo.lancamento_id
     where id = v_titulo1.id;

    -- Como na baixa: todas as parcelas recebidas, o BV da nota está recebido.
    if not exists (
      select 1 from public.titulos_receber
       where faturamento_id = v_faturamento_id and status = 'em_aberto'
    ) then
      update public.itens_bv set situacao = 'recebido'
       where id in (
         select fi.origem_id from public.faturamento_itens fi
          where fi.faturamento_id = v_faturamento_id and fi.origem_tipo = 'bv');
    end if;
  end if;

  -- 256: o Novo faturamento fecha o envio da produção, mesmo abaixo do
  -- previsto (o resto fica como saldo com o financeiro). No mensal fecha o
  -- mês, e o job só fica todo enviado quando todos os meses fecharem. O job
  -- encerrado fica finalizado, como no envio do GP. 292: cada job do Novo
  -- desta nota.
  if v_pelo_fin then
    foreach v_job_novo in array v_jobs_novo
    loop
      select j.status::text, j.faturamento_previsto into v_novo_status, v_novo_previsto
        from public.jobs j
       where j.id = v_job_novo;
      if public.job_faturamento_todo_enviado(v_job_novo, v_novo_previsto) then
        if v_novo_status = 'encerrado' then
          update public.jobs
             set faturamento_enviado_em = coalesce(faturamento_enviado_em, now()),
                 status = 'finalizado',
                 finalizado_em = now()
           where id = v_job_novo;
          if auth.uid() is not null then
            perform public.log_audit_event(
              'job.finalizado', v_tenant_id, 'job', v_job_novo::text,
              jsonb_build_object('momento', 'novo_faturamento', 'faturamento_id', v_faturamento_id)
            );
          end if;
        else
          update public.jobs
             set faturamento_enviado_em = coalesce(faturamento_enviado_em, now())
           where id = v_job_novo;
        end if;
      end if;
    end loop;
  end if;

  return v_faturamento_id;
end;
$function$;
