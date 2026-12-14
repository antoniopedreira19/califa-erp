-- Decisão 307, entrega 2 (14/12/2026): o arredondamento também no recebimento.
--
-- O Tiago aprovou a v6 do protótipo "Valor pago diferente da PP": até R$ 2,00,
-- para mais ou para menos, a linha de ENTRADA do banco fecha a NF a receber (ou o
-- recebimento avulso) pelo valor do banco, num clique, com a diferença na própria
-- baixa (lancamentos_financeiros.ajuste_valor, diferenca_tipo = 'arredondamento'),
-- o mesmo registro do pagamento. Só o arredondamento: desconto e motivo da parcial
-- continuam só no pagamento.
--
-- A escolha do Tiago para a receita: a do job passa ao valor RECEBIDO
-- (vw_job_rentabilidade.faturamento_realizado menos o arredondamento das NFs do
-- job). O imposto realizado continua calculado sobre a NF, e o
-- faturamento_realizado_bruto (o do Relatório de Faturamento) não muda: a nota
-- emitida é a mesma.
--
-- Uma NF com mais de um item divide o arredondamento pelo valor de cada item; a
-- parte de um item de BV fica fora da receita do job (o BV realizado segue o valor
-- do BV).
--
-- O que muda:
--   * _falta_do_documento_da_baixa e _quitar_documento_da_baixa: o título a
--     receber (a quitação faz o mesmo que baixar_titulo_receber: pago, conta,
--     lançamento e o BV recebido quando todas as parcelas da NF estão pagas).
--   * _registrar_diferenca_na_baixa: aceita a baixa de entrada (NF ou avulsa),
--     só com o arredondamento. Preserva a trava da decisão 308 (verba).
--   * arredondar_baixa_e_conciliar: aceita a linha de entrada.
--   * _arredondamento_recebido_do_job(job): a soma por job, SECURITY DEFINER
--     porque a view é security_invoker e o lançamento tem RLS do financeiro.
--   * vw_job_rentabilidade: faturamento_realizado menos o arredondamento. A view é
--     refeita a partir da definição atual (pg_get_viewdef) com duas trocas, e a
--     migration para se a definição não tiver o trecho esperado.

-- ---------------------------------------------------------------------------
-- 1. O que falta do documento da baixa
-- ---------------------------------------------------------------------------
create or replace function public._falta_do_documento_da_baixa(p_l public.lancamentos_financeiros)
returns numeric
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  if p_l.origem = 'pp_baixa' then
    return round((select valor from public.pedidos_compra_parcelas where id = p_l.pedido_compra_parcela_id)
                 - public._bruto_baixado('pp_baixa', p_l.pedido_compra_parcela_id), 2);
  end if;
  if p_l.origem = 'titulo_baixa' then
    return round((select valor from public.titulos_receber where id = p_l.titulo_receber_id)
                 - public._bruto_baixado('titulo_baixa', p_l.titulo_receber_id), 2);
  end if;
  return round((select valor from public.contas_avulsas where id = p_l.conta_avulsa_id)
               - public._bruto_baixado('avulsa_baixa', p_l.conta_avulsa_id), 2);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 2. Quitar o documento da baixa
-- ---------------------------------------------------------------------------
create or replace function public._quitar_documento_da_baixa(p_l public.lancamentos_financeiros, p_uid uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_fat_id      uuid;
  v_todos_pagos boolean;
begin
  if public._falta_do_documento_da_baixa(p_l) > 0.004 then
    return;
  end if;
  if p_l.origem = 'pp_baixa' then
    update public.pedidos_compra_parcelas
       set pago_em = p_l.data_movimento, pago_por = p_uid
     where id = p_l.pedido_compra_parcela_id and pago_em is null;
    if not exists (
      select 1 from public.pedidos_compra_parcelas
       where pedido_compra_id = p_l.pedido_compra_id and pago_em is null
    ) then
      update public.pedidos_compra
         set status = 'pago', pago_em = p_l.data_movimento, pago_por = p_uid
       where id = p_l.pedido_compra_id and status = 'aprovada';
    end if;
  elsif p_l.origem = 'titulo_baixa' then
    -- Como baixar_titulo_receber quando a baixa quita o título.
    update public.titulos_receber
       set status = 'pago',
           pago_em = p_l.data_movimento,
           pago_por = p_uid,
           conta_bancaria_recebimento_id = p_l.conta_bancaria_id,
           lancamento_id = p_l.id
     where id = p_l.titulo_receber_id and status = 'em_aberto'
    returning faturamento_id into v_fat_id;
    if v_fat_id is not null then
      select bool_and(status = 'pago') into v_todos_pagos
        from public.titulos_receber
       where faturamento_id = v_fat_id and status <> 'cancelado';
      if v_todos_pagos then
        update public.itens_bv b
           set situacao = 'recebido'
          from public.faturamento_itens fi
         where fi.faturamento_id = v_fat_id and fi.origem_tipo = 'bv' and b.id = fi.origem_id;
      end if;
    end if;
  else
    update public.contas_avulsas
       set status = 'baixada', pago_em = p_l.data_movimento, pago_por = p_uid,
           conta_bancaria_baixa_id = p_l.conta_bancaria_id
     where id = p_l.conta_avulsa_id and status = 'aprovada';
  end if;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Registrar a diferença na baixa: a entrada, só com o arredondamento
-- ---------------------------------------------------------------------------
create or replace function public._registrar_diferenca_na_baixa(p_lancamento_id uuid, p_tipo text, p_motivo text, p_ajuste numeric, p_uid uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_l      public.lancamentos_financeiros%rowtype;
  v_falta  numeric;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_ajuste numeric;
  v_entrada boolean;
begin
  select * into v_l from public.lancamentos_financeiros where id = p_lancamento_id for update;
  if not found then raise exception 'Baixa não encontrada.'; end if;
  v_entrada := v_l.natureza = 'entrada';
  if v_entrada then
    -- Decisão 307, entrega 2: no recebimento, só o arredondamento.
    if v_l.origem not in ('titulo_baixa', 'avulsa_baixa') then
      raise exception 'O arredondamento no recebimento vale para a NF a receber ou o recebimento avulso.';
    end if;
    if p_tipo <> 'arredondamento' then
      raise exception 'No recebimento, a diferença na baixa é só o arredondamento.';
    end if;
  elsif v_l.origem not in ('pp_baixa', 'avulsa_baixa') or v_l.natureza <> 'saida' then
    raise exception 'A diferença na baixa vale só para o pagamento de PP ou de avulsa.';
  end if;
  if v_l.fatura_cartao_id is not null then
    raise exception 'No cartão, a baixa é sempre do valor inteiro: o item entra inteiro na fatura.';
  end if;
  if v_l.extrato_linha_id is not null then
    raise exception 'A baixa já está conciliada: desfaça a conciliação antes.';
  end if;
  if exists (select 1 from public.lancamentos_financeiros j where j.juros_de_lancamento_id = v_l.id) then
    raise exception 'A baixa com juros e multa não leva desconto nem arredondamento.';
  end if;
  if v_l.diferenca_tipo is not null then
    raise exception 'Esta baixa já tem a diferença registrada.';
  end if;
  -- Decisão 308: o saldo da prestação da verba sai da verba paga; depois de
  -- enviada, a diferença não muda mais.
  if v_l.origem = 'pp_baixa' and exists (
    select 1
      from public.pp_verba_prestacoes pv
      join public.pedidos_compra pc on pc.id = pv.pedido_compra_id
     where pv.pedido_compra_id = v_l.pedido_compra_id
       and pc.verba_producao
       and pv.status in ('em_avaliacao', 'aprovada')
  ) then
    raise exception 'A prestação de contas desta verba já foi enviada ao financeiro: a diferença do pagamento não muda mais.';
  end if;

  v_falta := public._falta_do_documento_da_baixa(v_l);

  if p_tipo = 'desconto' then
    if v_falta <= 0.004 then
      raise exception 'O título já está quitado: não há desconto a registrar.';
    end if;
    if length(coalesce(v_motivo, '')) < 5 then
      raise exception 'Escreva o motivo do desconto.';
    end if;
    update public.lancamentos_financeiros
       set ajuste_valor = v_falta, diferenca_tipo = 'desconto', diferenca_motivo = v_motivo
     where id = v_l.id
    returning * into v_l;
    perform public._quitar_documento_da_baixa(v_l, p_uid);

  elsif p_tipo = 'arredondamento' then
    v_ajuste := round(coalesce(p_ajuste, 0), 2);
    if abs(v_ajuste) < 0.01 or abs(v_ajuste) > public._limite_do_arredondamento() then
      raise exception 'O arredondamento é de até R$ 2,00, para mais ou para menos.';
    end if;
    if v_ajuste > 0 and abs(v_falta - v_ajuste) >= 0.005 then
      raise exception 'O arredondamento não fecha o título: faltam R$ % depois da baixa.',
        translate(to_char(v_falta, 'FM999,999,990.00'), ',.', '.,');
    end if;
    if v_ajuste < 0 and v_falta > 0.004 then
      raise exception 'O banco % a mais, mas o título ainda não está quitado pela baixa.',
        case when v_entrada then 'recebeu' else 'pagou' end;
    end if;
    update public.lancamentos_financeiros
       set valor = case when v_ajuste < 0 then valor - v_ajuste else valor end,
           ajuste_valor = v_ajuste,
           diferenca_tipo = 'arredondamento',
           diferenca_motivo = coalesce(v_motivo,
             'Arredondamento de R$ ' || translate(to_char(abs(v_ajuste), 'FM990.00'), '.', ',')
             || case when v_ajuste > 0 then ' a menos' else ' a mais' end || ' na conciliação.')
     where id = v_l.id
    returning * into v_l;
    perform public._quitar_documento_da_baixa(v_l, p_uid);

  elsif p_tipo in ('combinado', 'erro', 'outro') then
    if v_falta <= 0.004 then
      raise exception 'A baixa cobre o título inteiro: não é parcial.';
    end if;
    if p_tipo <> 'combinado' and length(coalesce(v_motivo, '')) < 5 then
      raise exception 'Escreva o motivo da baixa parcial.';
    end if;
    update public.lancamentos_financeiros
       set diferenca_tipo = p_tipo,
           diferenca_motivo = coalesce(v_motivo, 'Pago em partes, como combinado com o fornecedor.')
     where id = v_l.id;
  else
    raise exception 'Tipo de diferença desconhecido.';
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (
    v_l.tenant_id,
    case when v_l.origem = 'pp_baixa' then 'pedido_compra'
         when v_l.origem = 'titulo_baixa' then 'titulo_receber'
         else 'conta_avulsa' end,
    coalesce(v_l.pedido_compra_id, v_l.titulo_receber_id, v_l.conta_avulsa_id)::text,
    'financeiro.diferenca_na_baixa',
    p_uid,
    jsonb_build_object('lancamento_id', v_l.id, 'tipo', p_tipo,
                       'ajuste', (select ajuste_valor from public.lancamentos_financeiros where id = v_l.id),
                       'falta_antes', v_falta, 'motivo', v_motivo)
  );
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Arredondar e conciliar: a linha de entrada também
-- ---------------------------------------------------------------------------
create or replace function public.arredondar_baixa_e_conciliar(p_linha_id uuid, p_lancamento_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_linha  extrato_linhas%rowtype;
  v_uid    uuid;
  v_l      public.lancamentos_financeiros%rowtype;
  v_dif    numeric;
  v_ajuste numeric;
begin
  v_linha := public._linha_pendente(p_linha_id);
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if v_linha.valor = 0 then
    raise exception 'A linha do banco não tem valor.';
  end if;

  select * into v_l from public.lancamentos_financeiros where id = p_lancamento_id;
  if not found or v_l.tenant_id <> v_linha.tenant_id or v_l.conta_bancaria_id <> v_linha.conta_bancaria_id then
    raise exception 'A baixa não é desta conta.';
  end if;
  if (v_linha.valor > 0) <> (v_l.natureza = 'entrada') then
    raise exception 'A baixa e a linha do banco estão em sentidos diferentes.';
  end if;

  -- O mesmo cálculo nos dois sentidos: o lançamento guarda o valor sem sinal.
  v_dif := round(abs(v_linha.valor) - v_l.valor, 2);
  if v_dif > 0.004 then
    v_ajuste := -v_dif;
  elsif v_dif > -0.005 then
    v_ajuste := public._falta_do_documento_da_baixa(v_l);
  else
    raise exception 'A baixa passa do valor da linha do banco.';
  end if;

  perform public._registrar_diferenca_na_baixa(v_l.id, 'arredondamento', null, v_ajuste, v_uid);
  perform public.conciliar_linha(p_linha_id, array[v_l.id], 'baixa', null, null);

  return jsonb_build_object('ajuste', v_ajuste);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. O arredondamento recebido de cada job
-- ---------------------------------------------------------------------------
create or replace function public._arredondamento_recebido_do_job(p_job_id uuid)
returns numeric
language sql
stable
security definer
set search_path to 'public'
as $function$
  -- Positivo: recebido a menos que a NF. Rateado pelo valor de cada item da NF.
  select coalesce(round(sum(l.ajuste_valor * fi.valor / nullif(fn.valor_total, 0)), 2), 0)
    from public.faturamento_itens fi
    join public.faturamentos fn on fn.id = fi.faturamento_id
    join public.titulos_receber t on t.faturamento_id = fn.id
    join public.lancamentos_financeiros l
      on l.titulo_receber_id = t.id
     and l.origem = 'titulo_baixa'
     and l.diferenca_tipo = 'arredondamento'
   where fi.origem_id = p_job_id
     and fi.origem_tipo in ('job', 'save')
     and fn.status = 'emitido'
     and public.is_tenant_member(fn.tenant_id);
$function$;

revoke all on function public._arredondamento_recebido_do_job(uuid) from public, anon;
grant execute on function public._arredondamento_recebido_do_job(uuid) to authenticated;

create index if not exists idx_lanc_arredondamento_titulo
  on public.lancamentos_financeiros (titulo_receber_id)
  where origem = 'titulo_baixa' and diferenca_tipo = 'arredondamento';

-- ---------------------------------------------------------------------------
-- 6. vw_job_rentabilidade: a receita realizada pelo valor recebido
-- ---------------------------------------------------------------------------
do $$
declare
  d text := pg_get_viewdef('public.vw_job_rentabilidade'::regclass, true);
  a1 text := E'AS honorarios_previstos\n           FROM jobs j';
  n1 text := E'AS honorarios_previstos,\n            _arredondamento_recebido_do_job(j.id) AS arredondamento_recebido\n           FROM jobs j';
  a2 text := E'    faturamento_realizado,\n        CASE';
  n2 text := E'    round(faturamento_realizado - arredondamento_recebido, 2) AS faturamento_realizado,\n        CASE';
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1
     or (length(d) - length(replace(d, a2, ''))) / length(a2) <> 1 then
    raise exception 'vw_job_rentabilidade mudou: revise a migration do arredondamento no recebimento.';
  end if;
  d := replace(replace(d, a1, n1), a2, n2);
  execute 'create or replace view public.vw_job_rentabilidade with (security_invoker = true) as ' || d;
end;
$$;

revoke all on public.vw_job_rentabilidade from anon;
grant select on public.vw_job_rentabilidade to authenticated;
