-- Ensaio, no tenant California Sandbox, do bloco que dá baixa em lote nas
-- PPs pelo planilhão (20261210900002). Mesmo código, com os ids do Sandbox:
--   - TESTE-1 (PP-00397, R$ 150) e TESTE-2 (PP-00572, R$ 3.000): devem ser
--     baixadas na Conta Teste, em Custo Operacional · Geral (provisório);
--   - TESTE-3 (PP-00576, R$ 800, informado R$ 799,99): a trava de valor
--     tem de pular a linha.
-- Em nome do admin do Sandbox. Só grava no Sandbox.

do $$
declare
  c_usuario  constant uuid := 'e660858e-98f3-4c4a-bcf9-c99977250d35';
  c_tenant   constant uuid := 'db9278e5-1293-407f-bd33-d71b7061a849';
  c_conta    constant uuid := 'c7198ff5-0957-4ac8-b046-1f6376d953cd';
  c_tipo     constant uuid := '624c9ab3-493d-48c1-aa58-731e1af23de8';
  c_subtipo  constant uuid := '3e75d025-8378-4d81-b49c-e0cde10e531f';
  r          record;
  v_forma    forma_pagamento;
  v_lanc     uuid;
  v_feitas   integer := 0;
  v_puladas  text[] := '{}';
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', c_usuario, 'role', 'authenticated')::text, true);

  for r in
    select s.cid, s.parcela_id, s.valor_plan, s.data_plan,
           pa.numero, pa.valor, pa.pago_em, pa.codigo_barras, pa.fatura_cartao_id, pa.tenant_id,
           pc.id as pp_id, pc.codigo, pc.status, pc.job_id,
           (select count(*) from public.lancamentos_financeiros lf
             where lf.pedido_compra_parcela_id = pa.id) as n_lanc
      from (values
        ('TESTE-1', 'e0f4b71b-3b08-48be-8d8f-411dd28f7c83'::uuid, 150::numeric, '2026-12-08'::date),
        ('TESTE-2', '2b7fdd0d-502a-4934-a487-715a021d4eb9'::uuid, 3000::numeric, '2026-12-09'::date),
        ('TESTE-3', '2045db47-3b6c-45ca-97d5-96359b6f83e1'::uuid, 799.99::numeric, '2026-12-09'::date)
      ) as s(cid, parcela_id, valor_plan, data_plan)
      left join public.pedidos_compra_parcelas pa on pa.id = s.parcela_id
      left join public.pedidos_compra pc on pc.id = pa.pedido_compra_id
     order by s.cid
  loop
    -- Trava: só baixa o que segue exatamente como na conferência.
    if r.pp_id is null or r.tenant_id <> c_tenant or r.status <> 'aprovada'
       or r.pago_em is not null or r.fatura_cartao_id is not null or r.n_lanc > 0
       or abs(r.valor - r.valor_plan) >= 0.005 then
      v_puladas := v_puladas || r.cid;
      continue;
    end if;

    v_forma := case when r.codigo_barras is not null then 'boleto' else 'pix' end;

    v_lanc := public.baixar_parcela_pp(
      r.parcela_id, r.data_plan, c_conta, c_tipo, c_subtipo,
      v_forma, null, r.valor_plan, '[]'::jsonb, 0, null
    );

    perform public.log_audit_event(
      'pedido_compra.parcela_paga', c_tenant, 'pedido_compra', r.pp_id::text,
      jsonb_build_object(
        'pp_codigo', r.codigo, 'parcela_id', r.parcela_id, 'parcela_numero', r.numero,
        'valor', r.valor, 'valor_baixa', r.valor_plan, 'retencoes', '[]'::jsonb,
        'juros', 0, 'fatura_competencia', null, 'pago_em', r.data_plan,
        'job_id', r.job_id, 'conta_bancaria_id', c_conta, 'lancamento_id', v_lanc,
        'forma_pagamento', v_forma, 'cartao_credito_id', null,
        'lote', 'ensaio_sandbox', 'conciliacao_id', r.cid
      )
    );
    v_feitas := v_feitas + 1;
  end loop;

  raise notice 'Baixas feitas: %. Puladas: %', v_feitas, v_puladas;
end;
$$;
