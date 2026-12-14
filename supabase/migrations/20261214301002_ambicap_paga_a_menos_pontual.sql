-- Correção pontual: 2 PPs da Ambicap pagas a menos em 08/12 (retenção não destrinchada).
--
-- Por quê: o banco pagou, num PIX de 4.358,45 em 08/12 na California Santander,
-- a PP-01385 por 1.887,00 (de 2.000,00) e a PP-01386 por 1.471,45 (de 1.765,39),
-- junto com a PP-01387 (1.000,00). O Tiago decidiu em 14/12 ("Sim, faça os 3")
-- quitar as duas pelo valor cheio, com a diferença registrada como retenção sem
-- detalhar, como na correção pontual de 12/12 (migration 20261212700001, que
-- criou e depois removeu a mesma função para outras 5 PPs).
--
-- O caminho de sempre não serve: `baixar_parcela_pp` passa as retenções por
-- `_retencoes_total`, que não aceita NAO_DESTRINCHADO. Esta função só aceita as
-- 2 parcelas abaixo e é removida logo depois do uso (migration seguinte).
--
--   PP-01385  2.000,00  pago 1.887,00 (08/12)  retenção 113,00
--   PP-01386  1.765,39  pago 1.471,45 (08/12)  retenção 293,94

create or replace function public.corrigir_pp_paga_a_menos_pontual(
  p_parcela_id        uuid,
  p_pago_em           date,
  p_conta_bancaria_id uuid,
  p_tipo_id           uuid,
  p_subtipo_id        uuid,
  p_forma_pagamento   forma_pagamento,
  p_valor_pago        numeric
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c_motivo constant text := 'Retenção não destrinchada — correção pontual aprovada pelo Tiago em 14/12';
  v_uid           uuid;
  v_parcela       pedidos_compra_parcelas%rowtype;
  v_pp            pedidos_compra%rowtype;
  v_total         integer;
  v_em_aberto     integer;
  v_subtipo_tipo  uuid;
  v_aberto        numeric;
  v_pago          numeric := round(p_valor_pago, 2);
  v_ajuste        numeric;
  v_lancamento_id uuid;
begin
  if p_parcela_id not in (
    'e54c1d5b-90ad-4a7f-870e-2e576362e15b',  -- PP-01385
    '04e5da70-13ac-40fd-8bd6-afebae3d04d2'   -- PP-01386
  ) then
    raise exception 'Esta correção só vale para as 2 PPs da Ambicap aprovadas pelo Tiago em 14/12.';
  end if;
  if p_pago_em is null then raise exception 'Informe a data do pagamento.'; end if;
  if p_forma_pagamento is null or p_forma_pagamento = 'cartao_credito' then
    raise exception 'Informe a forma de pagamento (fora do cartão).';
  end if;

  select * into v_parcela from public.pedidos_compra_parcelas where id = p_parcela_id for update;
  if not found then raise exception 'Parcela não encontrada.'; end if;

  v_uid := public._exige_financeiro_para_baixar(v_parcela.tenant_id);

  if v_parcela.pago_em is not null then raise exception 'Esta parcela já está paga.'; end if;
  if public._bruto_baixado('pp_baixa', p_parcela_id) > 0 then
    raise exception 'Esta parcela já tem baixa: a correção pontual é só para parcela sem baixa.';
  end if;

  select * into v_pp from public.pedidos_compra where id = v_parcela.pedido_compra_id;
  if v_pp.status <> 'aprovada' then
    raise exception 'A PP precisa estar aprovada (status atual: %).', v_pp.status;
  end if;
  if v_pp.verba_producao then raise exception 'PP de verba não entra nesta correção.'; end if;

  select tipo_id into v_subtipo_tipo from public.plano_contas_subtipos where id = p_subtipo_id;
  if not found then raise exception 'Subtipo não encontrado.'; end if;
  if v_subtipo_tipo <> p_tipo_id then raise exception 'Subtipo não pertence ao tipo escolhido.'; end if;

  v_aberto := v_parcela.valor;
  v_ajuste := round(v_aberto - v_pago, 2);
  if v_pago <= 0 or v_ajuste <= 0 then
    raise exception 'O valor pago precisa ficar entre zero e o valor da parcela (%).', v_aberto;
  end if;

  perform public._conta_da_baixa(p_conta_bancaria_id, v_parcela.tenant_id, p_pago_em, 'pagamento');

  select count(*)::int into v_total from public.pedidos_compra_parcelas where pedido_compra_id = v_pp.id;

  insert into public.lancamentos_financeiros (
    tenant_id, empresa_id, conta_bancaria_id, data_movimento, valor,
    natureza, descricao, plano_conta_tipo_id, plano_conta_subtipo_id,
    fornecedor_id, job_id, pedido_compra_id, pedido_compra_parcela_id,
    forma_pagamento, cartao_credito_id, origem, criado_por
  ) values (
    v_pp.tenant_id, v_pp.empresa_id, p_conta_bancaria_id, p_pago_em, v_pago,
    'saida',
    'PP ' || v_pp.codigo || ' ' || v_parcela.numero || '/' || v_total || ' — '
      || substring(v_pp.servico, 1, 60) || ' · ' || c_motivo,
    p_tipo_id, p_subtipo_id,
    v_pp.fornecedor_id, v_pp.job_id, v_pp.id, v_parcela.id,
    p_forma_pagamento, null, 'pp_baixa', v_uid
  )
  returning id into v_lancamento_id;

  insert into public.baixas_retencoes (tenant_id, lancamento_id, imposto, aliquota, valor, criado_por)
  values (v_parcela.tenant_id, v_lancamento_id, 'NAO_DESTRINCHADO', null, v_ajuste, v_uid);

  update public.pedidos_compra_parcelas
     set pago_em = p_pago_em, pago_por = v_uid
   where id = p_parcela_id;

  select count(*)::int into v_em_aberto
    from public.pedidos_compra_parcelas
   where pedido_compra_id = v_pp.id and pago_em is null;
  if v_em_aberto = 0 then
    update public.pedidos_compra
       set status = 'pago', pago_em = p_pago_em, pago_por = v_uid
     where id = v_pp.id;
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_pp.tenant_id, 'pedido_compra', v_pp.id::text, 'pedido_compra.parcela_paga', v_uid,
          jsonb_build_object(
            'pp_codigo', v_pp.codigo, 'parcela_id', v_parcela.id, 'parcela_numero', v_parcela.numero,
            'valor', v_parcela.valor, 'valor_pago', v_pago, 'ajuste_sem_nf', v_ajuste,
            'pago_em', p_pago_em, 'conta_bancaria_id', p_conta_bancaria_id,
            'forma_pagamento', p_forma_pagamento, 'lancamento_id', v_lancamento_id,
            'job_id', v_pp.job_id, 'motivo', c_motivo, 'correcao_pontual', true));

  return v_lancamento_id;
end;
$function$;

revoke all on function public.corrigir_pp_paga_a_menos_pontual(uuid, date, uuid, uuid, uuid, forma_pagamento, numeric) from public, anon;
grant execute on function public.corrigir_pp_paga_a_menos_pontual(uuid, date, uuid, uuid, uuid, forma_pagamento, numeric) to authenticated;
