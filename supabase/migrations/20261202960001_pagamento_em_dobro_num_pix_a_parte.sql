-- =============================================================================
-- 20261202960001 — Pagamento em dobro num PIX à parte (estende a decisão 290)
-- =============================================================================
-- A decisão 290 registra o pagamento a maior quando o MESMO PIX leva o título e
-- o excesso (`registrar_pago_a_mais_pela_linha`: excesso = linha − título).
-- Faltava o caso do título pago duas vezes em dois PIX: o primeiro já está
-- conciliado com a baixa do título, e o segundo, do mesmo valor, é inteiro
-- pagamento a maior. Sem título nesta linha, a função recusava ("Escolha o
-- título que esta linha do banco pagou"), e o dobro ficava como despesa, sem o
-- valor a recuperar.
--
-- Achado na conciliação de 09/11 do Santander (planilha da Fin: "PAGAMENTO
-- DUPLICADO" / "PAGO EM DUPLICIDADE"). Pedido do Tiago em 02/12/2026 ("Sim,
-- estenda"). Mudança aditiva: duas funções novas; nenhuma existente muda.
--
-- 1. `titulos_pagos_do_mesmo_valor(linha)`: os títulos já pagos (baixa de PP ou
--    de conta avulsa) com o mesmo valor da linha de saída, conciliados com
--    OUTRA linha do banco, a até 60 dias — os candidatos ao "pago em dobro".
-- 2. `registrar_pago_em_dobro_pela_linha(linha, baixa do título, motivo,
--    previsão)`: a linha inteira vira a saída "02 · Pagamento a maior" (sem job)
--    e o mesmo valor fica a recuperar do fornecedor, como na 290. O registro em
--    `pagamentos_a_maior` aponta a baixa do título pago da primeira vez
--    (`titulo_lancamento_id`); a baixa do título NÃO muda. A linha concilia
--    como 'baixa' só com a saída, e o Desfazer de sempre
--    (`_desfazer_pagamento_a_maior_da_linha`) apaga a saída e o valor a
--    recuperar, sem tocar no título.
-- =============================================================================

create or replace function public.titulos_pagos_do_mesmo_valor(p_linha_id uuid)
returns table (
  lancamento_id   uuid,
  titulo_ref      text,
  fornecedor      text,
  pago_em         date,
  valor           numeric,
  conta           text,
  outra_linha_id  uuid,
  outra_linha_data date
)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_linha extrato_linhas%rowtype;
begin
  select * into v_linha from public.extrato_linhas where id = p_linha_id;
  if not found then
    raise exception 'Linha do extrato não encontrada.';
  end if;
  perform public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if v_linha.valor >= 0 then
    return;
  end if;

  return query
  select l.id,
         public._ref_do_titulo_pago(l),
         coalesce(f.nome, pc.verba_titular_nome, a.descricao)::text,
         l.data_movimento,
         l.valor,
         cb.nome::text,
         e.id,
         e.data
    from public.lancamentos_financeiros l
    join public.extrato_linhas e on e.id = l.extrato_linha_id
    left join public.contas_bancarias cb on cb.id = l.conta_bancaria_id
    left join public.pedidos_compra pc on pc.id = l.pedido_compra_id
    left join public.contas_avulsas a on a.id = l.conta_avulsa_id
    left join public.fornecedores f on f.id = coalesce(l.fornecedor_id, pc.fornecedor_id, a.fornecedor_id)
   where l.tenant_id = v_linha.tenant_id
     and l.natureza = 'saida'
     and l.origem in ('pp_baixa', 'avulsa_baixa')
     and abs(l.valor - abs(v_linha.valor)) < 0.005
     and l.extrato_linha_id <> v_linha.id
     and l.data_movimento between v_linha.data - 60 and v_linha.data + 60
     -- A saída de um pagamento a maior não é título.
     and not exists (select 1 from public.pagamentos_a_maior p where p.saida_avulsa_id = l.conta_avulsa_id)
   order by abs(l.data_movimento - v_linha.data), l.data_movimento, 2;
end;
$function$;

create or replace function public.registrar_pago_em_dobro_pela_linha(
  p_linha_id uuid, p_lancamento_id uuid, p_motivo text, p_previsao date
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_linha     extrato_linhas%rowtype;
  v_uid       uuid;
  v_base      lancamentos_financeiros%rowtype;
  v_valor     numeric;
  v_plano     record;
  v_rateio    jsonb;
  v_ref       text;
  v_saida     uuid;
  v_recuperar uuid;
  v_lanc      uuid;
  v_id        uuid;
begin
  v_linha := public._linha_pendente(p_linha_id);
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if v_linha.valor >= 0 then
    raise exception 'O pagamento em dobro é de uma linha de saída do banco.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Escreva o que aconteceu no pagamento.';
  end if;
  if p_previsao is null then
    raise exception 'Informe a previsão da devolução.';
  end if;

  select * into v_base from public.lancamentos_financeiros where id = p_lancamento_id for update;
  if not found or v_base.tenant_id <> v_linha.tenant_id then
    raise exception 'O título pago não foi encontrado: recarregue a página.';
  end if;
  if v_base.natureza <> 'saida' or v_base.origem not in ('pp_baixa', 'avulsa_baixa') then
    raise exception 'Escolha a baixa de uma PP ou de uma conta avulsa.';
  end if;
  if exists (select 1 from public.pagamentos_a_maior p where p.saida_avulsa_id = v_base.conta_avulsa_id) then
    raise exception 'Esta baixa já é um pagamento a maior, não um título.';
  end if;
  if v_base.extrato_linha_id is null then
    raise exception 'O título ainda não está conciliado com o banco: se este PIX é o pagamento dele, concilie o título nesta linha.';
  end if;
  if v_base.extrato_linha_id = v_linha.id then
    raise exception 'O título já está nesta linha.';
  end if;
  v_valor := round(abs(v_linha.valor), 2);
  if abs(v_base.valor - v_valor) >= 0.005 then
    raise exception 'O PIX (%) e a baixa do título (%) não têm o mesmo valor: não é pagamento em dobro.',
      public._moeda_br(v_valor), public._moeda_br(v_base.valor);
  end if;

  select * into v_plano from public._plano_do_pagamento_a_maior(v_linha.tenant_id);
  v_ref := public._ref_do_titulo_pago(v_base);
  v_rateio := public._rateio_do_pagamento_a_maior(v_base);

  v_saida := public._avulsa_do_pagamento_a_maior(v_base, 'saida', 'Pagamento a maior · ' || v_ref || ' (pago em dobro)', v_valor,
                                                v_linha.data, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);
  v_lanc := public.baixar_conta_avulsa(v_saida, v_linha.data, v_linha.conta_bancaria_id, v_plano.tipo_id, v_plano.subtipo_id,
                                       (select forma_pagamento from public.contas_avulsas where id = v_saida));
  v_recuperar := public._avulsa_do_pagamento_a_maior(v_base, 'entrada', 'A recuperar · ' || v_ref || ' pago em dobro', v_valor,
                                                    p_previsao, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);

  insert into public.pagamentos_a_maior (
    tenant_id, empresa_id, fornecedor_id, extrato_linha_id, origem, titulo_ref, titulo_lancamento_id,
    saida_avulsa_id, recuperar_avulsa_id, valor, motivo, criado_por
  ) values (
    v_linha.tenant_id, v_base.empresa_id, v_base.fornecedor_id, v_linha.id, 'pago_a_mais', v_ref, v_base.id,
    v_saida, v_recuperar, v_valor, trim(p_motivo), v_uid
  )
  returning id into v_id;

  perform public.conciliar_linha(p_linha_id, array[v_lanc], 'baixa', null, null);

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_linha.tenant_id, 'pagamento_a_maior', v_id::text, 'conciliacao.pagamento_em_dobro_registrado', v_uid,
          jsonb_build_object('extrato_linha_id', v_linha.id, 'titulo', v_ref, 'titulo_lancamento_id', v_base.id,
                             'linha_do_titulo', v_base.extrato_linha_id, 'valor', v_valor, 'motivo', trim(p_motivo),
                             'saida_avulsa_id', v_saida, 'recuperar_avulsa_id', v_recuperar, 'previsao', p_previsao));

  return jsonb_build_object('id', v_id, 'valor', v_valor, 'titulo', v_ref,
                            'codigo', (select codigo from public.contas_avulsas where id = v_recuperar));
end;
$function$;

revoke all on function public.titulos_pagos_do_mesmo_valor(uuid) from public, anon;
revoke all on function public.registrar_pago_em_dobro_pela_linha(uuid, uuid, text, date) from public, anon;
grant execute on function public.titulos_pagos_do_mesmo_valor(uuid) to authenticated;
grant execute on function public.registrar_pago_em_dobro_pela_linha(uuid, uuid, text, date) to authenticated;
