-- Correção de dado (22/12/2026, pedido do Tiago): os jobs da Una BH passam do
-- cliente "Brasil Educação" (sigla UNA) para o cliente Ânima (sigla ANI), e a
-- NF 6466 é ligada ao job dela.
--
-- Por quê: subsidiária é o mesmo cliente, mesmo com outro CNPJ, para os jobs
-- saírem juntos no filtro, como na planilha do financeiro. As notas da Ânima já
-- são assim: um cliente só, e cada nota guarda o CNPJ do tomador dela.
--
-- O que muda:
--   * 4 jobs (UNA-1001 a UNA-1004), 3 orçamentos, 2 projetos e 2 projetos do
--     financeiro: cliente e marca (a de mesmo nome na Ânima; a marca padrão vira
--     a marca padrão). O código do job segue a sigla do cliente (revisão da
--     decisão 215), no próximo número da ANI; o antigo fica queimado;
--   * NFs 6596 e 6600: só o cliente;
--   * NF 6466: ligada à parcela de outubro do envio do UNA-1003, como a RPC
--     `passar_nf_da_planilha_ao_job` (decisão 276), que recusava a nota só porque
--     o cliente do job era outro. O rateio de regional da nota avulsa sai (a
--     regional é a mesma do job) e fica no evento da auditoria.
--
-- O que não muda: valor, CNPJ do tomador, empresa, regional, título, baixa e
-- linha do extrato. `jobs_aberturas` é retrato imutável e fica como estava.
--
-- A guarda `trg_orcamentos_cliente_segue_para_o_job` recusa trocar o cliente
-- depois que o job abriu, inclusive em migration. Ela é desligada só durante
-- este bloco, na mesma transação, e volta antes do fim.
--
-- Ou tudo muda, ou nada. Rodar de novo não faz nada.

do $$
declare
  v_ator    constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2'; -- Tiago, quem autorizou
  v_via     constant text := 'migration 20261222900009';
  v_tenant  uuid;
  v_de      uuid;
  v_para    uuid;
  v_mapa    jsonb;
  v_jobs    uuid[];
  v_orcs    uuid[];
  v_projs   uuid[];
  v_notas   uuid[];
  v_job     record;
  v_nota    record;
  v_item    record;
  v_parcela uuid;
  v_rateio  jsonb;
  v_seq     int;
  v_codigo  text;
  v_job_nf  uuid;
  v_antes   text;
  v_depois  text;
  v_qtd     int;
begin
  set local lock_timeout = '5s';

  select id into v_tenant from public.tenants where nome = 'Agência California';
  select id into v_de   from public.clientes where tenant_id = v_tenant and codigo_curto = 'UNA';
  select id into v_para from public.clientes where tenant_id = v_tenant and codigo_curto = 'ANI';
  if v_de is null or v_para is null
     or not exists (select 1 from public.jobs where tenant_id = v_tenant and cliente_id = v_de) then
    raise notice 'Os jobs já estão na Ânima ou não existem neste banco: nada a fazer.';
    return;
  end if;

  perform 1 from public.jobs where cliente_id = v_de order by id for update;
  select array_agg(id order by codigo) into v_jobs  from public.jobs where cliente_id = v_de;
  select array_agg(id) into v_orcs  from public.orcamentos where cliente_id = v_de;
  select array_agg(id) into v_projs from public.projetos where cliente_id = v_de;
  select array_agg(id) into v_notas from public.faturamentos where cliente_id = v_de;

  -- Tudo como no diagnóstico.
  if (select array_agg(codigo order by codigo) from public.jobs where id = any(v_jobs))
     is distinct from array['UNA-1001/26', 'UNA-1002/26', 'UNA-1003/26', 'UNA-1004/26'] then
    raise exception 'Os jobs do cliente UNA não são os do diagnóstico.';
  end if;
  if cardinality(v_orcs) <> 3 or cardinality(v_projs) <> 2
     or exists (select 1 from public.jobs where id = any(v_jobs) and orcamento_id <> all(v_orcs))
     or exists (select 1 from public.orcamentos where projeto_id = any(v_projs) and id <> all(v_orcs))
     or (select count(*) from public.projetos_financeiro where cliente_id = v_de) <> 2 then
    raise exception 'Os orçamentos ou projetos do cliente UNA não são os do diagnóstico.';
  end if;
  if (select array_agg(numero_nf order by numero_nf) from public.faturamentos where id = any(v_notas))
     is distinct from array['6596', '6600'] then
    raise exception 'As notas do cliente UNA não são as do diagnóstico.';
  end if;
  select (select count(*) from public.lancamentos_financeiros where cliente_id = v_de)
       + (select count(*) from public.contas_avulsas where cliente_id = v_de)
       + (select count(*) from public.contas_avulsas_recorrentes where cliente_id = v_de)
       + (select count(*) from public.desembolsos where cliente_id = v_de)
       + (select count(*) from public.envios_faturamento_lote where cliente_id = v_de)
       + (select count(*) from public.recebimentos_antes_nf where cliente_id = v_de)
       + (select count(*) from public.saves_avulsos where cliente_id = v_de)
       + (select count(*) from public.empresas where cliente_id = v_de)
    into v_qtd;
  if v_qtd <> 0 then
    raise exception 'O cliente UNA tem % registro(s) do financeiro fora do diagnóstico.', v_qtd;
  end if;

  -- Marca de lá -> marca de cá: padrão com padrão; as outras, pelo nome.
  select jsonb_object_agg(d.id::text, p.id) into v_mapa
    from public.cliente_produtos d
    join public.cliente_produtos p on p.cliente_id = v_para and p.ativo
     and ((d.padrao and p.padrao) or (not d.padrao and not p.padrao and lower(p.nome) = lower(d.nome)))
   where d.cliente_id = v_de;
  if exists (select 1 from public.cliente_produtos d where d.cliente_id = v_de and not v_mapa ? d.id::text) then
    raise exception 'Há marca do cliente UNA sem par na Ânima.';
  end if;

  -- A NF 6466, como no diagnóstico, e a parcela que ela cobre.
  select id into v_job_nf from public.jobs where id = any(v_jobs) and codigo = 'UNA-1003/26';
  select f.* into v_nota from public.faturamentos f
   where f.tenant_id = v_tenant and f.numero_nf = '6466' and f.status = 'emitido'
     and f.valor_total = 1174.33 and f.origem_tipo = 'avulso' and not f.faturado_pelo_financeiro
     and f.cliente_id = v_para
     for update;
  if not found then
    raise exception 'A NF 6466 não está como no diagnóstico.';
  end if;
  select count(*) into v_qtd from public.faturamento_itens where faturamento_id = v_nota.id;
  select i.* into v_item from public.faturamento_itens i where i.faturamento_id = v_nota.id;
  if v_qtd <> 1 or v_item.valor <> v_nota.valor_total or v_item.envio_parcela_id is not null
     or v_item.job_planilha_chave is null then
    raise exception 'O item da NF 6466 não está como no diagnóstico.';
  end if;
  if not exists (select 1 from public.jobs j where j.id = v_job_nf and j.status::text = 'aberto'
                    and coalesce(j.faturamento_save_previsto, 0) = 0
                    and j.empresa_id = v_nota.empresa_id) then
    raise exception 'O job da NF 6466 não está aberto, tem save ou é de outra empresa.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('regional_id', r.regional_id, 'percentual', r.percentual)), '[]'::jsonb)
    into v_rateio from public.faturamentos_regionais r where r.faturamento_id = v_nota.id;
  if v_rateio <> (select jsonb_build_array(jsonb_build_object('regional_id', j.regional_id, 'percentual', 100.00))
                    from public.jobs j where j.id = v_job_nf) then
    raise exception 'A regional da NF 6466 não é a do job.';
  end if;
  if (select count(*) from public.titulos_receber t where t.faturamento_id = v_nota.id) <> 1
     or not exists (select 1 from public.titulos_receber t
                     where t.faturamento_id = v_nota.id and t.status = 'pago' and t.valor = v_nota.valor_total) then
    raise exception 'O título da NF 6466 não está pago no valor da nota.';
  end if;
  select p.id into v_parcela
    from public.jobs_envio_faturamento_parcelas p
    join public.jobs_envio_faturamento e on e.id = p.envio_id
    join public.jobs_envio_faturamento_notas n on n.id = p.nota_id
   where p.job_id = v_job_nf and e.rejeitado_em is null and e.mes = date '2026-10-01'
     and p.valor = v_nota.valor_total and n.cnpj = v_nota.cnpj_tomador
     and not exists (select 1 from public.faturamento_itens i join public.faturamentos f on f.id = i.faturamento_id
                      where i.envio_parcela_id = p.id and f.status = 'emitido');
  if v_parcela is null
     or (select count(*) from public.jobs_envio_faturamento_parcelas p
           join public.jobs_envio_faturamento e on e.id = p.envio_id
          where p.job_id = v_job_nf and e.rejeitado_em is null and e.mes = date '2026-10-01') <> 1 then
    raise exception 'A parcela de outubro do UNA-1003 não está como no diagnóstico.';
  end if;

  -- O retrato do que não pode mudar.
  select md5(concat_ws('#',
      (select string_agg((to_jsonb(j) - '{cliente_id,produto_id,produto,codigo,updated_at,faturamento_enviado_em}'::text[])::text, '|' order by j.id)
         from public.jobs j where j.id = any(v_jobs)),
      (select string_agg((to_jsonb(o) - '{cliente_id,produto_id,updated_at}'::text[])::text, '|' order by o.id)
         from public.orcamentos o where o.id = any(v_orcs)),
      (select string_agg((to_jsonb(p) - '{cliente_id,produto_id,updated_at}'::text[])::text, '|' order by p.id)
         from public.projetos p where p.id = any(v_projs)),
      (select string_agg((to_jsonb(f) - '{cliente_id}'::text[])::text, '|' order by f.id)
         from public.faturamentos f where f.id = any(v_notas)),
      (select string_agg(t::text, '|' order by t.id) from public.titulos_receber t
        where t.faturamento_id = any(v_notas || v_nota.id)),
      (select string_agg(l::text, '|' order by l.id) from public.lancamentos_financeiros l
         join public.titulos_receber t on t.id = l.titulo_receber_id
        where t.faturamento_id = any(v_notas || v_nota.id))))
    into v_antes;

  -- A troca ------------------------------------------------------------
  alter table public.orcamentos disable trigger trg_orcamentos_cliente_segue_para_o_job;

  update public.projetos
     set cliente_id = v_para, produto_id = (v_mapa ->> produto_id::text)::uuid
   where id = any(v_projs);
  update public.projeto_marcas
     set produto_id = (v_mapa ->> produto_id::text)::uuid
   where v_mapa ? produto_id::text;
  update public.orcamentos
     set cliente_id = v_para, produto_id = (v_mapa ->> produto_id::text)::uuid
   where id = any(v_orcs);

  alter table public.orcamentos enable trigger trg_orcamentos_cliente_segue_para_o_job;

  -- O próximo número da sigla, como em `lib/codigos/jobs.ts`.
  select coalesce(max(substring(codigo from '^ANI-(\d{4})/26$')::int), 1000) into v_seq
    from public.codigos_de_job_usados where tenant_id = v_tenant;
  for v_job in
    select j.id, j.codigo, j.produto_id, j.produto from public.jobs j where j.id = any(v_jobs) order by j.codigo
  loop
    v_seq := v_seq + 1;
    v_codigo := 'ANI-' || lpad(v_seq::text, 4, '0') || '/26';
    update public.jobs j
       set cliente_id = v_para, codigo = v_codigo, produto_id = m.id, produto = m.nome
      from public.cliente_produtos m
     where j.id = v_job.id and m.id = (v_mapa ->> v_job.produto_id::text)::uuid;
    if not found then
      raise exception '%: a marca não tem par na Ânima.', v_job.codigo;
    end if;
    insert into public.audit_events (tenant_id, actor_user_id, acao, entidade_tipo, entidade_id, metadata)
    values (v_tenant, v_ator, 'job.cliente_trocado', 'job', v_job.id::text, jsonb_build_object(
      'codigo_anterior', v_job.codigo, 'codigo', v_codigo,
      'cliente_anterior_id', v_de, 'cliente_id', v_para,
      'marca_anterior', v_job.produto, 'marca_id', v_mapa ->> v_job.produto_id::text,
      'orcamentos', to_jsonb(v_orcs), 'projetos', to_jsonb(v_projs), 'notas', to_jsonb(v_notas),
      'motivo', 'Subsidiária é o mesmo cliente', 'via', v_via));
  end loop;

  update public.projetos_financeiro set cliente_id = v_para where cliente_id = v_de;
  update public.faturamentos set cliente_id = v_para where id = any(v_notas);

  -- A NF 6466 no job ----------------------------------------------------
  update public.faturamentos
     set origem_tipo = 'job', origem_id = v_job_nf, job_referencia_id = null,
         plano_conta_tipo_id = null, plano_conta_subtipo_id = null
   where id = v_nota.id;
  update public.faturamento_itens
     set origem_tipo = 'job', origem_id = v_job_nf, envio_parcela_id = v_parcela
   where id = v_item.id;
  delete from public.faturamentos_regionais where faturamento_id = v_nota.id;
  select j.* into v_job from public.jobs j where j.id = v_job_nf;
  insert into public.faturamentos_passagens_da_planilha (
    tenant_id, faturamento_id, job_id, job_planilha_chave, job_planilha_nome, nome_no_sistema, passado_por
  ) values (
    v_tenant, v_nota.id, v_job_nf, v_item.job_planilha_chave, v_item.job_planilha_nome, v_job.nome_financeiro, v_ator
  );
  if public.job_faturamento_todo_enviado(v_job_nf, v_job.faturamento_previsto) then
    update public.jobs set faturamento_enviado_em = coalesce(faturamento_enviado_em, now()) where id = v_job_nf;
  end if;
  insert into public.audit_events (tenant_id, actor_user_id, acao, entidade_tipo, entidade_id, metadata)
  values (v_tenant, v_ator, 'faturamento.passado_da_planilha_ao_job', 'faturamento', v_nota.id::text, jsonb_build_object(
    'numero_nf', v_nota.numero_nf, 'valor_total', v_nota.valor_total,
    'job_id', v_job_nf, 'job_codigo', v_job.codigo, 'modo', 'envio',
    'job_planilha_nome', v_item.job_planilha_nome,
    'antes', jsonb_build_object('origem_tipo', v_nota.origem_tipo, 'origem_id', v_nota.origem_id,
      'plano_conta_tipo_id', v_nota.plano_conta_tipo_id, 'plano_conta_subtipo_id', v_nota.plano_conta_subtipo_id,
      'item_valor', v_item.valor, 'rateio', v_rateio),
    'motivo', 'Nota já recebida ligada ao job do sistema', 'via', v_via));

  -- Conferência ---------------------------------------------------------
  select md5(concat_ws('#',
      (select string_agg((to_jsonb(j) - '{cliente_id,produto_id,produto,codigo,updated_at,faturamento_enviado_em}'::text[])::text, '|' order by j.id)
         from public.jobs j where j.id = any(v_jobs)),
      (select string_agg((to_jsonb(o) - '{cliente_id,produto_id,updated_at}'::text[])::text, '|' order by o.id)
         from public.orcamentos o where o.id = any(v_orcs)),
      (select string_agg((to_jsonb(p) - '{cliente_id,produto_id,updated_at}'::text[])::text, '|' order by p.id)
         from public.projetos p where p.id = any(v_projs)),
      (select string_agg((to_jsonb(f) - '{cliente_id}'::text[])::text, '|' order by f.id)
         from public.faturamentos f where f.id = any(v_notas)),
      (select string_agg(t::text, '|' order by t.id) from public.titulos_receber t
        where t.faturamento_id = any(v_notas || v_nota.id)),
      (select string_agg(l::text, '|' order by l.id) from public.lancamentos_financeiros l
         join public.titulos_receber t on t.id = l.titulo_receber_id
        where t.faturamento_id = any(v_notas || v_nota.id))))
    into v_depois;
  if v_antes is distinct from v_depois then
    raise exception 'Mudou algo além do cliente, da marca e do código; nada foi feito.';
  end if;
  if exists (select 1 from public.jobs where cliente_id = v_de)
     or exists (select 1 from public.orcamentos where cliente_id = v_de)
     or exists (select 1 from public.projetos where cliente_id = v_de)
     or exists (select 1 from public.projetos_financeiro where cliente_id = v_de)
     or exists (select 1 from public.faturamentos where cliente_id = v_de)
     or exists (select 1 from public.projeto_marcas where v_mapa ? produto_id::text)
     or exists (select 1 from pg_trigger where tgname = 'trg_orcamentos_cliente_segue_para_o_job' and tgenabled <> 'O') then
    raise exception 'Sobrou registro no cliente UNA ou a guarda ficou desligada; nada foi feito.';
  end if;
end $$;
