-- Correção de dado (22/12/2026, pedido do Tiago: "Corrigir as 5"): liga três
-- NFs já recebidas aos jobs delas. As outras duas das cinco (6465 e 6466) ficam
-- de fora: estão com cliente diferente do job, e a 6465 também com empresa e
-- regional diferentes.
--
-- Por quê: as NFs 6178 e 6212 foram registradas pelo job da planilha, antes de
-- o job existir no sistema, e a 6353 (uma nota só para os três meses) ficou
-- toda em outubro. O AMB-1032 e os meses de novembro e dezembro do UNM-1001
-- continuavam na fila de faturamento como se a nota não tivesse saído.
--
-- O que faz:
--   6178 -> AMB-1003, como Novo faturamento do job inteiro (o GP não enviou);
--   6212 -> AMB-1032, na parcela do envio do GP;
--   6353 -> UNM-1001, R$ 30.000,00 em cada mês: outubro pelo Novo faturamento,
--           novembro e dezembro nas parcelas do envio do GP.
-- Segue a RPC `passar_nf_da_planilha_ao_job` (decisão 276): o rateio de regional
-- da nota avulsa sai, porque a nota passa a ficar na regional do job, que é a
-- mesma. O rateio e o plano de contas antigos ficam no evento da auditoria.
--
-- O que não muda: valor da nota, título, baixa e linha do extrato.
--
-- Travas: cada nota precisa estar emitida, no valor do diagnóstico, com um item
-- e um título pago, na empresa, no cliente e na regional do job, e as parcelas
-- do envio sem nenhuma nota. Títulos e baixas são comparados antes e depois.
-- Ou as três mudam, ou nenhuma. Rodar de novo não faz nada.

do $$
declare
  v_ator   constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2'; -- Tiago, quem autorizou
  v_via    constant text := 'migration 20261222900008';
  v_tenant uuid;
  v_alvo   record;
  v_nota   record;
  v_job    record;
  v_item   record;
  v_par    record;
  v_rateio jsonb;
  v_antes  text;
  v_depois text;
  v_qtd    int;
  v_n      int := 0;
begin
  select id into v_tenant from public.tenants where nome = 'Agência California';

  for v_alvo in
    select * from (values
      ('6178', 153000.00, 'AMB-1003/26', 'novo'),
      ('6212',  28532.37, 'AMB-1032/26', 'envio'),
      ('6353',  90000.00, 'UNM-1001/26', 'meses')
    ) as a(numero, valor, job, modo)
  loop
    select j.* into v_job
      from public.jobs j
     where j.tenant_id = v_tenant and j.codigo = v_alvo.job
       for update;
    continue when not found;

    -- A nota como no diagnóstico. Já corrigida, não é encontrada.
    select f.* into v_nota
      from public.faturamentos f
     where f.tenant_id = v_tenant
       and f.numero_nf = v_alvo.numero
       and f.valor_total = v_alvo.valor
       and f.status = 'emitido'
       and case when v_alvo.modo = 'meses'
             then f.origem_tipo = 'job' and f.origem_id = v_job.id and f.faturado_pelo_financeiro
                  and f.mes_novo_faturamento = date '2026-10-01' and f.previsto_do_mes = 30000
             else f.origem_tipo = 'avulso' and not f.faturado_pelo_financeiro
           end
       and (select count(*) from public.faturamento_itens i where i.faturamento_id = f.id) = 1
       for update;
    continue when not found;

    select i.* into v_item from public.faturamento_itens i where i.faturamento_id = v_nota.id for update;
    if v_item.valor <> v_nota.valor_total or v_item.envio_parcela_id is not null
       or v_item.mes_referencia is not null or v_item.job_planilha_chave is null then
      raise exception 'NF %: o item não está como no diagnóstico.', v_alvo.numero;
    end if;
    if v_job.status::text <> 'aberto' or coalesce(v_job.faturamento_save_previsto, 0) <> 0 then
      raise exception '%: o job não está aberto ou tem save.', v_alvo.job;
    end if;
    if v_nota.empresa_id is distinct from v_job.empresa_id or v_nota.cliente_id is distinct from v_job.cliente_id then
      raise exception 'NF %: empresa ou cliente diferente do %.', v_alvo.numero, v_alvo.job;
    end if;
    if (select count(*) from public.titulos_receber t where t.faturamento_id = v_nota.id) <> 1
       or not exists (select 1 from public.titulos_receber t
                       where t.faturamento_id = v_nota.id and t.status = 'pago' and t.valor = v_nota.valor_total) then
      raise exception 'NF %: o título não está pago no valor da nota.', v_alvo.numero;
    end if;

    select md5(coalesce((select string_agg(t::text, '|' order by t.id) from public.titulos_receber t
                          where t.faturamento_id = v_nota.id), '')
            || coalesce((select string_agg(l::text, '|' order by l.id) from public.lancamentos_financeiros l
                          join public.titulos_receber t on t.id = l.titulo_receber_id
                         where t.faturamento_id = v_nota.id), ''))
      into v_antes;

    select coalesce(jsonb_agg(jsonb_build_object('regional_id', r.regional_id, 'percentual', r.percentual)), '[]'::jsonb)
      into v_rateio
      from public.faturamentos_regionais r where r.faturamento_id = v_nota.id;

    if v_alvo.modo in ('novo', 'envio') then
      if v_rateio <> jsonb_build_array(jsonb_build_object('regional_id', v_job.regional_id, 'percentual', 100.00)) then
        raise exception 'NF %: a regional da nota não é a do %.', v_alvo.numero, v_alvo.job;
      end if;
      if exists (select 1 from public.faturamento_itens i join public.faturamentos f on f.id = i.faturamento_id
                  where i.origem_id = v_job.id and f.status = 'emitido') then
        raise exception 'O % já tem nota.', v_alvo.job;
      end if;
    end if;

    if v_alvo.modo = 'novo' then
      if exists (select 1 from public.jobs_envio_faturamento e where e.job_id = v_job.id and e.rejeitado_em is null)
         or v_job.faturamento_previsto <> v_nota.valor_total then
        raise exception 'O % tem envio do GP ou previsto diferente da nota.', v_alvo.job;
      end if;
    end if;

    -- As parcelas do envio que a nota cobre: inteiras e sem nenhuma nota.
    if v_alvo.modo in ('envio', 'meses') then
      select count(*) into v_qtd
        from public.jobs_envio_faturamento_parcelas p
        join public.jobs_envio_faturamento e on e.id = p.envio_id
        join public.jobs_envio_faturamento_notas n on n.id = p.nota_id
       where p.job_id = v_job.id and e.rejeitado_em is null
         and n.cnpj = v_nota.cnpj_tomador
         and (   (v_alvo.modo = 'envio' and e.mes is null and p.valor = v_nota.valor_total)
              or (v_alvo.modo = 'meses' and e.mes in (date '2026-11-01', date '2026-12-01') and p.valor = 30000))
         and not exists (select 1 from public.faturamento_itens i join public.faturamentos f on f.id = i.faturamento_id
                          where i.envio_parcela_id = p.id and f.status = 'emitido');
      if v_qtd <> (case when v_alvo.modo = 'envio' then 1 else 2 end)
         or v_qtd <> (select count(*) from public.jobs_envio_faturamento_parcelas p
                        join public.jobs_envio_faturamento e on e.id = p.envio_id
                       where p.job_id = v_job.id and e.rejeitado_em is null) then
        raise exception '%: as parcelas do envio não estão como no diagnóstico.', v_alvo.job;
      end if;
    end if;

    if v_alvo.modo = 'meses' then
      -- Nota com mais de um item vai sem job no cabeçalho, como na emissão.
      update public.faturamentos set origem_id = null where id = v_nota.id;
      update public.faturamento_itens
         set valor = 30000, mes_referencia = date '2026-10-01', previsto_do_mes = 30000
       where id = v_item.id;
      for v_par in
        select p.id, p.valor from public.jobs_envio_faturamento_parcelas p
          join public.jobs_envio_faturamento e on e.id = p.envio_id
         where p.job_id = v_job.id and e.rejeitado_em is null
         order by e.mes
      loop
        insert into public.faturamento_itens (
          tenant_id, faturamento_id, origem_tipo, origem_id, envio_parcela_id, valor,
          job_planilha_chave, job_planilha_nome
        ) values (
          v_tenant, v_nota.id, 'job', v_job.id, v_par.id, v_par.valor,
          v_item.job_planilha_chave, v_item.job_planilha_nome
        );
      end loop;
    else
      update public.faturamentos
         set origem_tipo = 'job', origem_id = v_job.id, job_referencia_id = null,
             faturado_pelo_financeiro = (v_alvo.modo = 'novo'),
             plano_conta_tipo_id = null, plano_conta_subtipo_id = null
       where id = v_nota.id;
      update public.faturamento_itens
         set origem_tipo = 'job', origem_id = v_job.id,
             envio_parcela_id = case when v_alvo.modo = 'envio' then (
               select p.id from public.jobs_envio_faturamento_parcelas p
                 join public.jobs_envio_faturamento e on e.id = p.envio_id
                where p.job_id = v_job.id and e.rejeitado_em is null) end
       where id = v_item.id;
      delete from public.faturamentos_regionais where faturamento_id = v_nota.id;
      insert into public.faturamentos_passagens_da_planilha (
        tenant_id, faturamento_id, job_id, job_planilha_chave, job_planilha_nome, nome_no_sistema, passado_por
      ) values (
        v_tenant, v_nota.id, v_job.id, v_item.job_planilha_chave, v_item.job_planilha_nome,
        v_job.nome_financeiro, v_ator
      );
    end if;

    if public.job_faturamento_todo_enviado(v_job.id, v_job.faturamento_previsto) then
      update public.jobs set faturamento_enviado_em = coalesce(faturamento_enviado_em, now()) where id = v_job.id;
    else
      raise exception '%: o faturamento não ficou completo depois da ligação.', v_alvo.job;
    end if;

    if (select sum(i.valor) from public.faturamento_itens i where i.faturamento_id = v_nota.id) <> v_nota.valor_total then
      raise exception 'NF %: a soma dos itens não fecha com a nota.', v_alvo.numero;
    end if;
    select md5(coalesce((select string_agg(t::text, '|' order by t.id) from public.titulos_receber t
                          where t.faturamento_id = v_nota.id), '')
            || coalesce((select string_agg(l::text, '|' order by l.id) from public.lancamentos_financeiros l
                          join public.titulos_receber t on t.id = l.titulo_receber_id
                         where t.faturamento_id = v_nota.id), ''))
      into v_depois;
    if v_antes <> v_depois then
      raise exception 'NF %: o título ou a baixa mudou.', v_alvo.numero;
    end if;

    insert into public.audit_events (tenant_id, actor_user_id, acao, entidade_tipo, entidade_id, metadata)
    values (
      v_tenant, v_ator,
      case when v_alvo.modo = 'meses' then 'faturamento.itens_divididos_por_mes'
           else 'faturamento.passado_da_planilha_ao_job' end,
      'faturamento', v_nota.id::text,
      jsonb_build_object(
        'numero_nf', v_nota.numero_nf, 'valor_total', v_nota.valor_total,
        'job_id', v_job.id, 'job_codigo', v_job.codigo, 'modo', v_alvo.modo,
        'job_planilha_nome', v_item.job_planilha_nome,
        'antes', jsonb_build_object(
          'origem_tipo', v_nota.origem_tipo, 'origem_id', v_nota.origem_id,
          'plano_conta_tipo_id', v_nota.plano_conta_tipo_id,
          'plano_conta_subtipo_id', v_nota.plano_conta_subtipo_id,
          'item_valor', v_item.valor, 'rateio', v_rateio),
        'motivo', 'Nota já recebida ligada ao job do sistema', 'via', v_via)
    );
    v_n := v_n + 1;
  end loop;

  if v_n = 0 then
    raise notice 'As três notas já estão ligadas ou não existem neste banco: nada a fazer.';
  elsif v_n <> 3 then
    raise exception 'Só % das 3 notas estão como no diagnóstico; nada foi feito.', v_n;
  end if;
end $$;
